import {readFile, rename, writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {proArchiveStartSeconds, proGameDate, tournamentIndex, wikiTournament} from '../lib/pro-collection.mjs';

const registryPath = 'lib/data/registry.json';
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const [registry, catalog, directory] = await Promise.all([
  readJSON(registryPath), readJSON('lib/data/catalog.json'), readJSON('lib/data/team-directory.json'),
]);
const args = process.argv.slice(2);
const mode = args[0]?.startsWith('--') ? args.shift() : undefined;
const snapshotPath = args[0];
if (args.length > 1 || (mode && !['--discover', '--backfill'].includes(mode))) {
  throw new Error('Usage: node scripts/sync-liquipedia.mjs [--discover | --backfill] [revision-response.json]');
}

const wiki = 'https://liquipedia.net/deadlock';
const aliases = new Map(directory.flatMap(team => [team.name, ...(team.aliases ?? [])].map(name => [name.toLowerCase(), team.name])));
const teamName = name => aliases.get(name.toLowerCase()) ?? name;
// Liquipedia still lists the former Abrahams name for the squad that entered JAMRAVE as Lost Whisper.
const seriesOverrides = {'141318935': {'Abrahams': 'Lost Whisper'}, '141341700': {'Abrahams': 'Lost Whisper'}};
const names = new Map(Object.entries(catalog.heroes).map(([id, hero]) => [hero.name.toLowerCase(), Number(id)]));
for (const [alias, name] of Object.entries({
  geist: 'lady geist', harrow: 'nurse harrow', nurse: 'nurse harrow', danny: 'deadman danny', doorman: 'the doorman',
  mo: 'mo & krill', 'mo and krill': 'mo & krill', moandkrill: 'mo & krill',
})) names.set(alias, names.get(name));

// Liquipedia lists an aborted lobby for this game. The replacement agrees with the draft, result and duration.
const completedMatchIds = {'139876239': '139878037'};
const byId = new Map(registry.map(game => [game.id, game]));
const pagesByTitle = new Map();
const stageParents = new Map();
const historical = mode === '--backfill';
const coverage = {sourcePages: 0, publishedIds: 0, withoutIds: 0, unavailable: [], rejected: []};

let afterWikiRequest = 0;
async function wikiJson(query) {
  const contact = process.env.LIQUIPEDIA_CONTACT;
  if (!contact) throw new Error('Set LIQUIPEDIA_CONTACT to a project contact before requesting the Liquipedia API.');
  await delay(Math.max(0, afterWikiRequest - Date.now()));
  const response = await fetch(`${wiki}/api.php?${new URLSearchParams(query)}`, {
    headers: {'User-Agent': `DLPRO/1.0 (${contact})`, 'Accept-Encoding': 'gzip'},
    signal: AbortSignal.timeout(35_000),
  });
  afterWikiRequest = Date.now() + 2100;
  if (!response.ok) throw new Error(`Liquipedia API returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.error) throw new Error(result.error.info ?? 'Liquipedia API request failed.');
  return result;
}

function keepRevisions(response) {
  if (!Array.isArray(response.query?.pages)) throw new Error('Liquipedia did not return event revisions.');
  for (const page of response.query.pages) if (!page.missing && page.revisions?.length) pagesByTitle.set(page.title, page);
}

async function readRevisions(titles) {
  for (let index = 0; index < titles.length; index += 12) {
    keepRevisions(await wikiJson({
      action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', redirects: '1',
      format: 'json', formatversion: '2', titles: titles.slice(index, index + 12).join('|'),
    }));
  }
}

const nightShiftTitle = (edition, region) => `Deadlock Night Shift/${edition}/${region}`;
const recentEditions = (first, regions) => {
  const newestSaved = Math.max(first, ...registry.filter(match => regions.includes(match.region) && match.edition)
    .map(match => match.edition));
  const count = Math.max(newestSaved + 2, first + 2) - first + 1;
  const lower = historical ? first : Math.max(first, newestSaved - 3);
  return Array.from({length: count - (lower - first)}, (_, offset) => lower + offset)
    .flatMap(edition => regions.map(region => nightShiftTitle(edition, region)));
};

if (snapshotPath) {
  keepRevisions(await readJSON(snapshotPath));
} else {
  const index = await wikiJson({action: 'parse', page: 'Recent Tournament Results', prop: 'text', format: 'json', formatversion: '2'});
  if (typeof index.parse?.text !== 'string') throw new Error('Liquipedia tournament index is unavailable.');
  const titles = new Set([...tournamentIndex(index.parse.text), ...recentEditions(58, ['NA', 'EU']), ...recentEditions(1, ['APAC']),
    'JAMRAVE/1', '1win tourney deadlock/05', 'BUBCUP/2026/October', 'Nocturne Swim/1', 'Nocturne Swim/2',
    'EGB Deadlock Cup/2', 'EGB Deadlock Cup/1']);
  if (historical) for (const game of registry) if (game.liquipedia?.title) titles.add(game.liquipedia.title);
  await readRevisions([...titles]);
}

for (const page of pagesByTitle.values()) {
  if (/\/(group stage|playoffs|results|qualifiers?)$/i.test(page.title)) continue;
  for (const stage of wikiTournament(page).stages) stageParents.set(stage, page.title);
}
if (!snapshotPath) await readRevisions([...stageParents.keys()].filter(title => !pagesByTitle.has(title)));

function draftPart(fields, team, group) {
  const keys = [...fields.keys()].filter(key => new RegExp(`^t${team}${group}\\d+$`).test(key) && fields.get(key))
    .sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
  const ids = keys.map(key => names.get(fields.get(key).toLowerCase()));
  return keys.length && ids.every(Boolean) ? ids : null;
}

function validatedEvent(candidate, metadata, archived) {
  const raw = metadata.match_info;
  const {map, teams: listedTeams, winner, edition} = candidate;
  const id = completedMatchIds[candidate.listedId] ?? candidate.listedId;
  if (!raw || String(raw.match_id) !== id || raw.players?.length !== 12 || raw.match_outcome !== 0 ||
      ![0, 1].includes(raw.winning_team) || !Number.isFinite(raw.start_time) || raw.start_time < proArchiveStartSeconds ||
      !Number.isFinite(raw.duration_s) || raw.duration_s <= 0) throw new Error('Incomplete, aborted, or out-of-range game metadata.');
  const teams = listedTeams.map(name => teamName(seriesOverrides[id]?.[name] ?? name));
  if (teams[0] === teams[1]) throw new Error('Bracket lists the same team on both sides.');
  const sideNames = ['amber', 'sapphire'];
  const sideFromWiki = map.get(`team${winner}side`)?.toLowerCase();
  if (sideNames.includes(sideFromWiki) && sideNames[raw.winning_team] !== sideFromWiki) throw new Error('Winning side disagrees with Liquipedia.');
  const length = map.get('length')?.split(':').map(Number);
  if (length?.length === 2 && length.every(Number.isFinite) && Math.abs(raw.duration_s - (length[0] * 60 + length[1])) > 2) {
    throw new Error('Duration disagrees with Liquipedia.');
  }
  const draftTeams = teams.map((name, index) => {
    const team = index + 1;
    const side = sideNames[winner === team ? raw.winning_team : 1 - raw.winning_team];
    const picks = draftPart(map, team, 'h');
    const bans = draftPart(map, team, 'b');
    const actual = raw.players.filter(player => player.team === sideNames.indexOf(side)).map(player => player.hero_id);
    if (actual.length !== 6 || picks?.some(pick => !actual.includes(pick))) throw new Error(`Draft disagrees for ${name}.`);
    return {name, side, picks, bans, firstRoundBans: edition && bans?.length >= 2 ? bans.slice(0, 2) : undefined};
  });
  const vod = candidate.vod?.replace(/^(https:\/\/youtu\.be\/[\w-]+)&t=/, '$1?t=');
  return {
    ...archived, id, name: candidate.name, ...(edition ? {edition} : {}),
    date: proGameDate(candidate, raw.start_time), region: candidate.region, stage: candidate.stage, game: candidate.game,
    teams, winnerName: teams[winner - 1], sourceUrl: candidate.sourceUrl,
    series: {id: existingSeries.get(candidate.seriesId) ?? candidate.seriesId, bestOf: candidate.bestOf, teams, sourceUrl: candidate.sourceUrl},
    liquipedia: {title: candidate.title, revision: candidate.revision, matchId: candidate.listedId, patch: candidate.patch, vod},
    draft: {teams: draftTeams},
  };
}

const candidates = new Map();
const existingSeries = new Map();
for (const page of pagesByTitle.values()) {
  const parentTitle = stageParents.get(page.title) ?? page.title.replace(/\/(group stage|playoffs|results|qualifiers?)$/i, '');
  const parent = parentTitle === page.title ? undefined : pagesByTitle.get(parentTitle);
  const result = wikiTournament(page, parent);
  if (!result.games.length && !result.missingIds) continue;
  coverage.sourcePages++;
  coverage.withoutIds += result.missingIds;
  for (const game of result.games) {
    const id = completedMatchIds[game.listedId] ?? game.listedId;
    const saved = byId.get(id);
    if (saved?.liquipedia?.title && saved.liquipedia.title !== game.title) continue;
    if (saved?.series?.id) existingSeries.set(game.seriesId, saved.series.id);
    if (!saved && !mode && !snapshotPath) continue;
    if (candidates.has(id) && !saved) {
      const previous = candidates.get(id);
      if (previous.title !== game.title) console.warn(`Several brackets list match ${id}. Keeping ${previous.title}.`);
      continue;
    }
    candidates.set(id, game);
  }
}
if (!coverage.sourcePages) throw new Error('Liquipedia returned no tournament brackets.');
console.log(`Found ${candidates.size} published match IDs across ${coverage.sourcePages} source pages.`);
coverage.publishedIds = candidates.size;
const updated = new Map();
const newRaw = new Map();
const pending = [...candidates].filter(([id, game]) => byId.get(id)?.liquipedia?.revision !== game.revision);
for (let index = 0; index < pending.length; index += 4) {
  await Promise.all(pending.slice(index, index + 4).map(async ([id, game]) => {
    let metadata;
    try {
      metadata = await readJSON(`lib/data/raw/${id}.json`).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return gameMetadata(id);
      });
    } catch (error) {
      coverage.unavailable.push({id, event: game.name, reason: error.message});
      return;
    }
    try {
      updated.set(id, validatedEvent(game, metadata, byId.get(id)));
      if (!byId.has(id)) newRaw.set(id, metadata);
    } catch (error) {
      coverage.rejected.push({id, event: game.name, reason: error.message});
    }
  }));
}

if (newRaw.size) await storeNewMatches(newRaw);
const archive = [...registry.map(match => updated.get(match.id) ?? match), ...[...newRaw.keys()].sort((a, b) => Number(a) - Number(b)).map(id => updated.get(id))];
const serialized = JSON.stringify(archive, null, 2) + '\n';
if (await readFile(registryPath, 'utf8') !== serialized) await writeJSON(registryPath, serialized);
console.log(`Verified ${newRaw.size} new games and updated ${updated.size - newRaw.size} saved games.`);
console.log(JSON.stringify(coverage, null, 2));
if (pending.length && !updated.size && coverage.unavailable.length === pending.length) {
  throw new Error('Deadlock API metadata was unavailable for every pending game.');
}

async function gameMetadata(id) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`https://api.deadlock-api.com/v1/matches/${id}/metadata?is_custom=true&disable_steam=true`, {
      headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(30_000),
    });
    if (response.ok) return response.json();
    const retryAfter = response.headers.get('Retry-After');
    const wait = /^\d+$/.test(retryAfter ?? '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
    await response.body?.cancel();
    if (![429, 503].includes(response.status) || attempt >= 1 || !Number.isFinite(wait) || wait > 30_000) {
      throw new Error(`Deadlock API returned HTTP ${response.status}.`);
    }
    await delay(Math.max(0, wait) + 1000);
  }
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
      try {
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
      } catch (error) {
        console.warn(`Some profile names were unavailable. Using account IDs for those players. ${error.message}`);
      }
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
