import {readFile, rename, writeFile} from 'node:fs/promises';

const registryPath = 'lib/data/registry.json';
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const registry = await readJSON(registryPath);
const catalog = await readJSON('lib/data/catalog.json');
const [mode, offline, ...extra] = process.argv.slice(2);
const discover = mode === '--discover';
if (extra.length || (offline && !discover)) {
  throw new Error('Usage: node scripts/sync-liquipedia.mjs [--discover] [revision-response.json]');
}
const snapshotPath = discover ? offline : mode;
const titleFor = match => `Deadlock Night Shift/${match.edition}/${match.region}`;
const lastEdition = Math.max(...registry.map(match => match.edition));
const lookupTitles = Array.from({length: 6}, (_, i) => lastEdition - 1 + i)
  .flatMap(edition => ['NA', 'EU'].map(region => titleFor({edition, region})));
const titles = discover ? lookupTitles : [...new Set(registry.map(titleFor))];
const wiki = 'https://liquipedia.net/deadlock';
const names = new Map(Object.entries(catalog.heroes).map(([id, hero]) => [hero.name.toLowerCase(), Number(id)]));
for (const [alias, name] of Object.entries({geist: 'lady geist', harrow: 'nurse harrow', danny: 'deadman danny', doorman: 'the doorman'})) {
  names.set(alias, names.get(name));
}
const teamNames = new Map([['c9', 'Cloud9'], ['aimerz esports', 'AIMERZ+']]);

// The reported ID is the aborted 85-second lobby. The replayed game matches the
// Liquipedia duration, winning side and both hero lineups.
const completedMatchIds = {'139876239': '139878037'};
const response = snapshotPath ? await readJSON(snapshotPath) : await getWikiRevisions();
const updated = new Map();
const newRaw = new Map();
const archivedById = new Map(registry.map(match => [match.id, match]));

if (!Array.isArray(response.query?.pages)) throw new Error('Liquipedia did not return event revisions.');
let completedScans = 0;
let failures = 0;
for (const page of response.query.pages) {
  if (!titles.includes(page.title) || page.missing) continue;
  const revision = page.revisions?.[0];
  if (!revision) throw new Error(`Missing Liquipedia revision for ${page.title}.`);
  completedScans++;
  const wikitext = revision.slots.main.content.replace(/<!--[\s\S]*?-->/g, '');
  const date = wikitext.match(/^\|\s*date\s*=\s*(\d{4}-\d{2}-\d{2})\s*$/m)?.[1];
  const patch = wikitext.match(/^\|\s*patch\s*=([^\n]+)$/m)?.[1]?.trim();
  if (!date) throw new Error(`Missing event date for ${page.title}.`);

  const sourceUrl = `${wiki}/${encodeURIComponent(page.title.replaceAll(' ', '_')).replaceAll('%2F', '/')}`;
  const [edition, region] = page.title.split('/').slice(1);
  const blocks = [...wikitext.matchAll(/^\|(R\d+M\d+)\s*=\s*\{\{Match\s*\|\s*bestof\s*=\s*(\d+)\s*([\s\S]*?)(?=^\|R\d+M\d+\s*=\s*\{\{Match|(?![\s\S]))/gm)];
  for (const [, round, bestOfText, body] of blocks) {
    const bestOf = Number(bestOfText);
    const stage = bestOf === 1 ? 'Challenger' : 'Finals';
    const teams = [...body.matchAll(/\|\s*opponent([12])\s*=\s*\{\{TeamOpponent\s*\|([^|}]+)/g)]
      .sort((a, b) => Number(a[1]) - Number(b[1]))
      .map(([, , value]) => teamNames.get(value.trim().toLowerCase()) ?? value.trim());
    const played = [...body.matchAll(/\|\s*map(\d+)\s*=\s*\{\{Map\b([\s\S]*?)\}\}/g)];
    const archivedGame = played.map(([, , map]) => {
      const listedId = /\|\s*matchid\s*=\s*(\d+)/.exec(map)?.[1];
      return archivedById.get(completedMatchIds[listedId] ?? listedId);
    }).find(Boolean);
    const seriesId = archivedGame?.series.id ?? `${edition}-${region}-${round}`;
    for (const [, game, map] of played) {
      const fields = Object.fromEntries([...map.matchAll(/\|\s*(\w+)\s*=([^|\n}]*)/g)]
        .map(([, key, value]) => [key, value.trim()]));
      if (!/^[1-9]\d{0,15}$/.test(fields.matchid ?? '')) continue;
      const id = completedMatchIds[fields.matchid] ?? fields.matchid;
      const archived = archivedById.get(id);
      if (!archived && !discover) continue;
      if (discover && archived?.liquipedia?.revision === revision.revid) continue;
      const winnerName = teams[Number(fields.winner) - 1];
      if (!archived && (!winnerName || !fields.length)) continue;
      try {
        if (teams.length !== 2 || !winnerName) {
          throw new Error(`Incomplete Liquipedia bracket data for ${id}.`);
        }
        const rawPath = `lib/data/raw/${id}.json`;
        const metadata = await readJSON(rawPath).catch(error => {
          if (error.code !== 'ENOENT' || archived || !discover) throw error;
          return gameMetadata(id);
        });
        const raw = metadata.match_info;
        if (String(raw.match_id) !== id || !Array.isArray(raw.players) || raw.players.length !== 12) {
          throw new Error(`Incomplete game metadata for ${id}.`);
        }
        const draftTeams = teams.map((name, index) => {
          const team = index + 1;
          const bans = draftHeroes(fields, team, 'b');
          // Night Shift records each team's two opening bans in slots 1 and 2.
          const firstRoundBans = fields[`t${team}b1`] && fields[`t${team}b2`] ? bans?.slice(0, 2) : undefined;
          return {name, side: fields[`team${team}side`], picks: draftHeroes(fields, team, 'h'), bans, firstRoundBans};
        });

        for (const draft of draftTeams) {
          const side = draft.side;
          if (side !== 'amber' && side !== 'sapphire') throw new Error(`Unknown side for ${id}.`);
          const actual = raw.players.filter(player => player.team === (side === 'amber' ? 0 : 1)).map(player => player.hero_id);
          if (draft.picks?.length !== actual.length || draft.picks.some(pick => !actual.includes(pick))) {
            throw new Error(`Liquipedia picks disagree with completed match ${id} for ${draft.name}.`);
          }
        }
        const winningSide = fields[`team${fields.winner}side`];
        const [minutes, seconds] = fields.length.split(':').map(Number);
        if (raw.match_outcome !== 0 || raw.winning_team !== (winningSide === 'amber' ? 0 : 1) ||
            raw.duration_s !== minutes * 60 + seconds) {
          throw new Error(`Liquipedia result disagrees with completed match ${id}.`);
        }
        if (updated.has(id)) throw new Error(`Duplicate Liquipedia match ${id}.`);
        const vod = fields.vod?.replace(/^(https:\/\/youtu\.be\/[\w-]+)&t=/, '$1?t=');
        updated.set(id, {
          ...archived,
          id,
          name: `Night Shift #${edition}`,
          edition: Number(edition), date, region, stage, game: Number(game),
          teams, winnerName,
          sourceUrl,
          series: {...archived?.series, id: seriesId, bestOf, teams, sourceUrl},
          liquipedia: {title: page.title, revision: revision.revid, matchId: fields.matchid, patch, vod},
          draft: {teams: draftTeams},
        });
        if (!archived) newRaw.set(id, metadata);
      } catch (error) {
        if (!discover) throw error;
        console.warn(`Keeping current archive for match ${id}. ${error.message}`);
        failures++;
      }
    }
  }
}
if (!discover && updated.size !== registry.length) {
  throw new Error(`Liquipedia coverage was ${updated.size}/${registry.length}; the archive was left unchanged.`);
}
if (discover && !completedScans) throw new Error('No Night Shift event revisions were available.');
if (newRaw.size) await storeNewMatches(newRaw);
const archive = [...registry.map(match => updated.get(match.id) ?? match), ...[...newRaw.keys()].map(id => updated.get(id))];
const serialized = JSON.stringify(archive, null, 2) + '\n';
if (await readFile(registryPath, 'utf8') !== serialized) await writeJSON(registryPath, serialized);
console.log(`Updated ${updated.size} games, including ${newRaw.size} new games, from ${completedScans} Liquipedia event revisions.`);
if (failures) console.warn(`${failures} games could not be verified and will be retried on the next scan.`);

function draftHeroes(fields, team, kind) {
  const prefix = `t${team}${kind}`;
  const keys = Object.keys(fields).filter(key => key.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length))).sort();
  if (!keys.length) return null;
  return keys.map(key => {
    const name = fields[key].toLowerCase();
    const id = names.get(name);
    if (!id) throw new Error(`Unrecognized Liquipedia hero "${name}".`);
    return id;
  });
}

async function getWikiRevisions() {
  const contact = process.env.LIQUIPEDIA_CONTACT;
  if (!contact) throw new Error('Set LIQUIPEDIA_CONTACT to a project contact before requesting the Liquipedia API.');
  const query = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main',
    format: 'json', formatversion: '2', titles: titles.join('|'),
  });
  const request = await fetch(`${wiki}/api.php?${query}`, {
    headers: {'User-Agent': `DLPRO/1.0 (${contact})`, 'Accept-Encoding': 'gzip'},
    signal: AbortSignal.timeout(15000),
  });
  if (!request.ok) throw new Error(`Liquipedia API returned HTTP ${request.status}.`);
  return request.json();
}

async function gameMetadata(id) {
  const response = await fetch(`https://api.deadlock-api.com/v1/matches/${id}/metadata?disable_steam=true`, {
    headers: {Accept: 'application/json'},
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`Deadlock API returned HTTP ${response.status}.`);
  return response.json();
}

async function writeJSON(path, content) {
  await writeFile(`${path}.tmp`, content);
  await rename(`${path}.tmp`, path);
}

async function storeNewMatches(matches) {
  const profilePath = 'lib/data/profiles.json';
  const profiles = await readJSON(profilePath);
  const known = new Set(profiles.map(profile => profile.account_id));
  const needed = [...new Set([...matches.values()].flatMap(match => match.match_info.players.map(player => player.account_id)))]
    .filter(id => Number.isSafeInteger(id) && id > 0 && !known.has(id));
  if (needed.length) {
    for (let index = 0; index < needed.length; index += 40) {
      const requested = new Set(needed.slice(index, index + 40));
      const response = await fetch(`https://api.deadlock-api.com/v1/players/steam?account_ids=${[...requested].join(',')}`, {
        headers: {Accept: 'application/json'},
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`Could not resolve new player names (HTTP ${response.status}).`);
      const found = await response.json();
      if (!Array.isArray(found)) throw new Error('Deadlock API did not return player names.');
      profiles.push(...found.filter(profile => typeof profile.personaname === 'string' &&
        profile.personaname.trim() && requested.delete(profile.account_id)));
    }
    await writeJSON(profilePath, JSON.stringify(profiles) + '\n');
  }
  for (const [id, metadata] of matches) {
    // The normalized views use these fields. Omit position paths and other replay-only data.
    const {match_info: match, hero_build_ids} = metadata;
    const {duration_s, match_id, start_time, match_outcome, winning_team, damage_matrix} = match;
    const players = match.players.map(({
      account_id, player_slot, team, hero_id, items, stats, kills, deaths, assists, net_worth, mvp_rank,
    }) => ({account_id, player_slot, team, hero_id, items, stats, kills, deaths, assists, net_worth, mvp_rank}));
    await writeJSON(`lib/data/raw/${id}.json`, JSON.stringify({
      match_info: {duration_s, match_id, start_time, match_outcome, winning_team, damage_matrix, players},
      hero_build_ids,
    }) + '\n');
  }
}
