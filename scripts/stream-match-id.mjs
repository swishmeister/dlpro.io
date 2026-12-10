// Reads the Deadlock match ID off a live stream's spectator HUD ("MATCH: 151593353", bottom right)
// and follows the match's live stats through the Deadlock API.
//
//   node scripts/stream-match-id.mjs <stream-url>             print the match ID once
//   node scripts/stream-match-id.mjs <stream-url> --watch     keep checking, print each new match ID
//   node scripts/stream-match-id.mjs <stream-url> --stats     print the ID, then a live scoreboard
//   node scripts/stream-match-id.mjs --publish <site-url>     follow every live series (from <site-url>/api/live,
//       which lists a series from its Liquipedia start time) and report each game's match ID to the site, for
//       the live series popup. For each series' stream it reads the match ID once a minute until it finds it,
//       then follows that game's broadcast (no more stream reads) until it ends, then looks for the next game,
//       until a team has won the series. It gives up on a series after --give-up <minutes> (default 60) with no
//       game found, and exits once no series is left to follow. Needs LIVE_PUBLISH_TOKEN in the environment.
//
// Needs yt-dlp and ffmpeg on the machine (winget install yt-dlp.yt-dlp Gyan.FFmpeg).
import {spawn, spawnSync} from 'node:child_process';
import {existsSync, readdirSync} from 'node:fs';
import {mkdtemp, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createWorker} from 'tesseract.js';
import {assignSides, deadlockApi, formatClock, gameClock, liveQueryUrl, playerQuery, rulesQuery, sseParser, teamColor} from '../lib/live-stats.mjs';

const args = process.argv.slice(2);
const option = name => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const site = option('--publish')?.replace(/\/$/, '');
const giveUpMinutes = Number(option('--give-up') ?? 60);
const streamUrl = !site ? args.find(arg => !arg.startsWith('--')) : undefined;
const watch = args.includes('--watch') || Boolean(site);
const stats = args.includes('--stats');
const checkSeconds = 60;
const framesPerCheck = 3;
// The spectator HUD's "MATCH: …" line, in a frame scaled to 1920x1080.
// The spectator HUD's bottom-right corner (at 1080p): "MATCH: <id>", sometimes with a "SERVER CPU" line under
// it, which pushes the match line up a little. The area takes both lines; readMatchId picks out the match.
const codeArea = {x: 1640, y: 1028, width: 280, height: 52};

if (!streamUrl && !site) {
  console.error('Usage: node scripts/stream-match-id.mjs <stream-url> [--watch] [--stats]\n'
    + '       node scripts/stream-match-id.mjs --publish <site-url> [--give-up <minutes>]');
  process.exit(1);
}
const token = process.env.LIVE_PUBLISH_TOKEN;
if (site && !token) {
  console.error('Set LIVE_PUBLISH_TOKEN to the site\'s publish token.');
  process.exit(1);
}

function findYtDlp() {
  if (spawnSync('yt-dlp', ['--version']).status === 0) return 'yt-dlp';
  const packages = join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Packages');
  const folder = existsSync(packages) && readdirSync(packages).find(name => name.startsWith('yt-dlp.yt-dlp_'));
  const exe = folder && join(packages, folder, 'yt-dlp.exe');
  if (exe && existsSync(exe)) return exe;
  throw new Error('yt-dlp not found. Install it with: winget install yt-dlp.yt-dlp');
}

function run(command, commandArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs);
    let out = '', err = '';
    child.stdout.on('data', data => out += data);
    child.stderr.on('data', data => err += data);
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve(out) : reject(new Error(`${command} exited ${code}: ${err.trim().split('\n').at(-1)}`)));
  });
}

async function videoUrl(ytDlp, page) {
  const out = await run(ytDlp, ['--js-runtimes', 'node', '-g', '-f', 'bv*[height<=1080]/b', page]);
  const url = out.trim().split('\n').at(-1);
  if (!url?.startsWith('http')) throw new Error('Could not get a video URL for that stream. Is it live?');
  return url;
}

// Saves a few frames a second apart, cropped to the match line and prepared for OCR (dark text on white).
async function grabCodeImages(url, folder) {
  const {x, y, width, height} = codeArea;
  await run('ffmpeg', [
    '-loglevel', 'error', '-y', '-i', url, '-frames:v', String(framesPerCheck),
    '-vf', `fps=1,scale=1920:1080,crop=${width}:${height}:${x}:${y},scale=iw*6:ih*6:flags=lanczos,format=gray,negate`,
    join(folder, 'code-%d.png'),
  ]);
  return (await readdir(folder)).filter(name => name.startsWith('code-')).map(name => join(folder, name));
}

async function readMatchId(worker, images) {
  const votes = new Map();
  for (const image of images) {
    const {data} = await worker.recognize(image);
    const id = data.text.match(/MATCH\W*(\d{8,10})/)?.[1] ?? data.text.match(/\d{8,10}/)?.[0];
    if (id) votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

async function getJson(url, init) {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status} ${await response.text()}`);
  return response.json();
}

// Match IDs are sequential, so a correct read sits near the newest public match.
async function looksCurrent(id) {
  const active = await getJson(`${deadlockApi}/v1/matches/active`).catch(() => []);
  const newest = Math.max(0, ...active.map(match => match.match_id));
  return !newest || Math.abs(Number(id) - newest) < 200_000;
}

async function findMatchId(ytDlp, worker, page) {
  const folder = await mkdtemp(join(tmpdir(), 'stream-match-'));
  try {
    const url = await videoUrl(ytDlp, page);
    return await readMatchId(worker, await grabCodeImages(url, folder));
  } finally {
    await rm(folder, {recursive: true, force: true});
  }
}

/** Calls onRow for each row a live query streams, until it ends, the signal aborts or onRow returns true. */
async function streamQuery(query, broadcastUrl, onRow, signal) {
  const response = await fetch(liveQueryUrl(query, broadcastUrl), {signal});
  if (!response.ok || !response.body) throw new Error(`Live query failed: HTTP ${response.status}`);
  const decoder = new TextDecoder();
  let done = false;
  const feed = sseParser((event, data) => {
    if (event === 'error') throw new Error(`Live query error: ${data}`);
    if (event === 'end') done = true;
    if (event === 'message' && onRow(JSON.parse(data))) done = true;
  });
  const reader = response.body.getReader();
  while (!done) {
    const {done: finished, value} = await reader.read();
    if (finished) break;
    feed(decoder.decode(value, {stream: true}));
  }
  await reader.cancel().catch(() => {});
}

const broadcastFor = async matchId => (await getJson(`${deadlockApi}/v1/matches/${matchId}/live/url`)).broadcast_url;

/** The first full set of ten-plus players the broadcast reports, to tell which teams are playing. */
async function playersIn(broadcastUrl) {
  const players = new Map();
  const signal = AbortSignal.timeout(90_000);
  await streamQuery(playerQuery, broadcastUrl, row => {
    players.set(String(row.steamId ?? row.name), row);
    return players.size >= 12;
  }, signal).catch(error => { if (!signal.aborted) throw error; });
  return [...players.values()];
}

function printScoreboard(tick, players, rules) {
  console.log(`\n— ${formatClock(gameClock(tick, rules))} —`);
  for (const team of [2, 3]) {
    const side = [...players.values()].filter(player => player.team === team).sort((a, b) => b.souls - a.souls);
    console.log(`${teamColor(team)} · ${side.reduce((sum, player) => sum + player.souls, 0).toLocaleString()} souls`);
    for (const p of side) {
      console.log(`  ${p.name.padEnd(18)} ${`${p.kills}/${p.deaths}/${p.assists}`.padEnd(9)} ${String(p.souls).padStart(6)} souls ${String(p.damage).padStart(6)} dmg`);
    }
  }
}

// Prints a scoreboard every 15 seconds until the broadcast ends.
async function followStats(matchId) {
  const broadcastUrl = await broadcastFor(matchId);
  const players = new Map();
  let rules = null, tick = 0, printedAt = 0;
  const controller = new AbortController();
  streamQuery(rulesQuery, broadcastUrl, row => { rules = row; }, controller.signal).catch(() => {});
  await streamQuery(playerQuery, broadcastUrl, row => {
    players.set(String(row.steamId ?? row.name), row);
    tick = Math.max(tick, row.tick);
    if (Date.now() - printedAt > 15_000 && players.size >= 12) {
      printScoreboard(tick, players, rules);
      printedAt = Date.now();
    }
  });
  controller.abort();
  console.log('\nBroadcast ended.');
}

/* --publish. Each stream is "looking" (reading the match ID once a minute) or "playing" (following a game's
   broadcast for its result, without reading the stream). */
const streams = new Map();
/** Games won so far in each series, as Liquipedia had them when the watcher first saw it plus the games the
    watcher saw end since (Liquipedia's results lag). */
const seriesWins = new Map();
const minute = 60_000;

/** The in-game team (2 or 3) that won, once the broadcast shows a winner; null if it ends without one. */
async function gameWinner(broadcastUrl) {
  let winner = null;
  await streamQuery(rulesQuery, broadcastUrl, row => {
    if (row.winner === 2 || row.winner === 3) winner = row.winner;
    return winner !== null;
  });
  return winner;
}

/** The winner from the match's record, which the Deadlock API has a few minutes after the game: checked once a
    minute for up to 15 minutes. Its teams are 0 and 1; returned as in-game teams 2 and 3, with the players. */
async function recordedWinner(matchId) {
  for (let attempt = 0; attempt < 15; attempt++) {
    const record = await getJson(`${deadlockApi}/v1/matches/${matchId}/metadata`).catch(() => null);
    const info = record?.match_info;
    if (info && (info.winning_team === 0 || info.winning_team === 1)) {
      // Rosters often have no account IDs, so sides are matched on name tags: the record has none, Steam does.
      const ids = (info.players ?? []).map(player => player.account_id);
      const query = ids.map(id => `account_ids=${id}`).join('&');
      const profiles = await getJson(`${deadlockApi}/v1/players/steam?${query}`).catch(() => []);
      const names = new Map((Array.isArray(profiles) ? profiles : []).map(profile => [profile.account_id, profile.personaname ?? '']));
      return {
        winner: info.winning_team + 2,
        players: info.players.map(player => ({team: player.team + 2, steamId: player.account_id, name: names.get(player.account_id) ?? ''})),
      };
    }
    await delay(minute);
  }
  return null;
}

/** Follows a game to its end, counts the win for its series, and returns its stream to looking. When the
    broadcast can't be followed (it can end before the watcher joins), the match's record says who won. */
async function followGame(state, entry, matchId, broadcastUrl, players) {
  let winner = broadcastUrl ? await gameWinner(broadcastUrl).catch(error => {
    console.error(`${entry.teams.join(' vs ')}: couldn't follow the broadcast of match ${matchId} (${error.message}); checking its record.`);
    return null;
  }) : null;
  if (winner === null) {
    const recorded = await recordedWinner(matchId);
    if (recorded) {
      winner = recorded.winner;
      // The stream's own read of the players has their in-game names; the record's are the fallback.
      if (!players?.some(player => player.name)) players = recorded.players;
    }
  }
  state.finished.add(matchId);
  state.phase = 'looking';
  state.since = Date.now();
  if (winner === null) return console.log(`${timeNow()}  Match ${matchId} ended; no winner found.`);
  const side = assignSides(players, entry.rosters)[winner];
  if (side === null) return console.log(`${timeNow()}  Match ${matchId} ended; couldn't tell which team won.`);
  const wins = seriesWins.get(entry.series);
  wins[side]++;
  console.log(`${timeNow()}  Match ${matchId} won by ${entry.teams[side]}: ${entry.teams[0]} ${wins[0]}–${wins[1]} ${entry.teams[1]}`);
  if (Math.max(...wins) > entry.bestOf / 2) {
    await finish(entry, `${entry.teams[side]} won the series ${Math.max(...wins)}–${Math.min(...wins)}`);
  }
}

/** Tells the site the watcher is done with a series, so neither it nor the Worker's cron starts on it again. */
async function finish(entry, reason) {
  await report({series: entry.series, done: true, reason});
  console.log(`${timeNow()}  ${entry.teams.join(' vs ')}: done (${reason}).`);
}

const timeNow = () => new Date().toLocaleTimeString();

/** Which of the series live on one stream a game belongs to: the one whose rosters (or name tags) fit the
    game's players; failing that, the one that started last (Liquipedia's results lag, so an earlier one is
    probably over). */
function pickSeries(entries, players) {
  const fits = entries.find(candidate => assignSides(players, candidate.rosters)[2] !== null);
  return fits ?? [...entries].sort((a, b) => (b.startsAt ?? 0) - (a.startsAt ?? 0))[0];
}

/** One minute's work: read the match ID on each stream still looking for its game. Returns whether any series
    is left to follow. */
async function publishPass(ytDlp, worker) {
  const {live} = await getJson(`${site}/api/live`, {cache: 'no-store'});
  const open = live.filter(entry => entry.captureUrl && !entry.done);
  for (const entry of open) if (!seriesWins.has(entry.series)) seriesWins.set(entry.series, [...entry.wins]);
  const byStream = new Map();
  for (const entry of open) byStream.set(entry.captureUrl, [...byStream.get(entry.captureUrl) ?? [], entry]);
  for (const [capture, entries] of byStream) {
    if (!streams.has(capture)) streams.set(capture, {phase: 'looking', since: Date.now(), finished: new Set()});
    const state = streams.get(capture);
    if (state.phase === 'playing') continue;
    if (Date.now() - state.since > giveUpMinutes * minute) {
      for (const entry of entries) await finish(entry, `no game found for ${giveUpMinutes} minutes`);
      streams.delete(capture);
      continue;
    }
    const matchId = await findMatchId(ytDlp, worker, capture).catch(error => {
      console.error(`${capture}: ${error.message}`);
      return null;
    });
    // The last game's ID can stay on screen for a while after it ends.
    if (!matchId || state.finished.has(Number(matchId))) continue;
    if (!await looksCurrent(matchId)) {
      console.error(`${capture}: read ${matchId}, which is far from the newest match IDs; skipping.`);
      continue;
    }
    const broadcastUrl = await broadcastFor(matchId).catch(() => null);
    const players = broadcastUrl ? await playersIn(broadcastUrl).catch(() => []) : [];
    const entry = pickSeries(entries, players);
    await report({series: entry.series, matchId: Number(matchId), broadcastUrl});
    console.log(`${timeNow()}  ${entry.teams.join(' vs ')}: game ${seriesWins.get(entry.series).reduce((a, b) => a + b, 0) + 1}, match ${matchId}`);
    state.phase = 'playing';
    followGame(state, entry, Number(matchId), broadcastUrl, players);
  }
  return open.length > 0 || [...streams.values()].some(state => state.phase === 'playing');
}

const report = body => getJson(`${site}/api/live`, {
  method: 'POST', headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify(body),
}).catch(error => console.error(`Report failed: ${error.message}`));

const ytDlp = findYtDlp();
const worker = await createWorker('eng');
// Block mode (6): the area can hold two lines of text.
await worker.setParameters({tessedit_char_whitelist: 'MATCH:0123456789 ', tessedit_pageseg_mode: '6'});
let workerOpen = true;
try {
  if (site) {
    for (;;) {
      const busy = await publishPass(ytDlp, worker).catch(error => {
        console.error(error.message);
        return true;
      });
      if (!busy) {
        console.log(`${timeNow()}  No live series left to follow; stopping.`);
        break;
      }
      await delay(checkSeconds * 1000);
    }
  } else {
    let last = null;
    do {
      const id = await findMatchId(ytDlp, worker, streamUrl).catch(error => {
        console.error(error.message);
        return null;
      });
      if (!id) {
        if (!watch) process.exitCode = 1;
        console.error('No match ID on screen right now (between games, or the HUD is hidden).');
      } else if (id !== last) {
        last = id;
        const warning = await looksCurrent(id) ? '' : '  (far from the newest public match ID: check the stream)';
        console.log(`${new Date().toLocaleTimeString()}  Match ID: ${id}${warning}`);
        if (stats) {
          await worker.terminate();
          workerOpen = false;
          await followStats(id);
          break;
        }
      }
      if (watch) await delay(checkSeconds * 1000);
    } while (watch);
  }
} finally {
  if (workerOpen) await worker.terminate();
}
