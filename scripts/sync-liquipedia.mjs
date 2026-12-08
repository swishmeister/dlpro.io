import {readFile, rename, writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {inPortalScope, isApacEvent, portalTournaments, wikiStructure, proArchiveStart, proArchiveStartSeconds, proGameDate, tournamentIndex, wikiTournament} from '../lib/pro-collection.mjs';

import {exactBracketMap, inTournamentWindow} from '../lib/competitive-classification.mjs';
import {createTeamIdentity, teamSpellings} from '../lib/team-identity.mjs';
import {mergeDirectoryRosters, registeredScrimTeams, rosterSides} from '../lib/scrim-collection.mjs';

const registryPath = 'lib/data/registry.json';
const bracketsPath = 'lib/data/official-brackets.json';
const prizesPath = 'lib/data/tournament-prizes.json';
const spellingsPath = 'lib/data/team-names.json';
const upcomingPath = 'lib/data/upcoming-tournaments.json';
const structuresPath = 'lib/data/event-brackets.json';
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const [registry, catalog, directory, savedBrackets, scrims, review, savedPrizes, archivedGames, savedSpellings] = await Promise.all([
  readJSON(registryPath), readJSON('lib/data/catalog.json'), readJSON('lib/data/team-directory.json'),
  readJSON(bracketsPath), readJSON('lib/data/scrims.json'), readJSON('lib/data/scrim-review.json'), readJSON(prizesPath),
  readJSON('lib/data/events.json'), readJSON(spellingsPath).catch(() => ({})),
]);
const args = process.argv.slice(2);
const mode = args[0]?.startsWith('--') ? args.shift() : undefined;
const snapshotPath = args[0];
if (args.length > 1 || (mode && !['--discover', '--backfill', '--brackets-only'].includes(mode))) {
  throw new Error('Usage: node scripts/sync-liquipedia.mjs [--discover | --backfill | --brackets-only] [revision-response.json]');
}

const wiki = 'https://liquipedia.net/deadlock';
const {name: teamName} = createTeamIdentity(directory, savedSpellings);
// Each account's most recent official team (hand-listed directory players first). When Liquipedia's draft or
// sides disagree with a replay, these rosters decide whether the replay is still the listed teams' game.
const accountTeams = new Map(mergeDirectoryRosters(registeredScrimTeams(archivedGames, teamName), directory)
  .flatMap(team => team.players.map(player => [player.accountId, team.name])));
const apacTitles = new Set(registry.filter(isApacEvent).flatMap(game => game.liquipedia?.title ? [game.liquipedia.title] : []));
const apacFamilies = new Set([...apacTitles].flatMap(title => /^([^/]+)\/\d+$/.test(title) ? [title.split('/')[0]] : []));
const isExcludedTitle = title => isApacEvent({title}) || apacTitles.has(title) || apacFamilies.has(title.split('/')[0]);
// Liquipedia still lists the former Abrahams name for the squad that entered JAMRAVE as Lost Whisper.
const seriesOverrides = {'141318935': {'Abrahams': 'Lost Whisper'}, '141341700': {'Abrahams': 'Lost Whisper'}};
const names = new Map(Object.entries(catalog.heroes).map(([id, hero]) => [hero.name.toLowerCase(), Number(id)]));
for (const [alias, name] of Object.entries({
  geist: 'lady geist', talon: 'grey talon', harrow: 'nurse harrow', nurse: 'nurse harrow', danny: 'deadman danny', doorman: 'the doorman',
  mo: 'mo & krill', 'mo and krill': 'mo & krill', moandkrill: 'mo & krill',
})) names.set(alias, names.get(name));

// The listed IDs refer to a replaced lobby (#65 EU) and a typo (#66 NA), respectively.
const completedMatchIds = {'139876239': '139878037', '149790409': '142790409'};
// The #66 EU qualifier lists the correct IDs with Games 1 and 2's durations swapped.
const correctedDurations = {'142592828': 1889, '142617065': 2194};
// The #59 NA qualifier repeats Game 1's side assignments for Game 2; its replay confirms the swapped sides and all twelve picks.
const correctedSides = {'111701120': ['sapphire', 'amber']};
const byId = new Map(registry.map(game => [game.id, game]));
const linkedIds = new Map(registry.filter(game => game.liquipedia?.matchId)
  .map(game => [game.liquipedia.matchId, game.id]));
const bracketMatchId = game => completedMatchIds[game.listedId] ?? linkedIds.get(game.listedId) ?? game.listedId;
const pagesByTitle = new Map();
const stageParents = new Map();
const historical = mode === '--backfill';
const coverage = {sourcePages: 0, publishedIds: 0, withoutIds: 0, unavailable: [], rejected: []};

// Liquipedia's API terms: at most one request every 2 seconds, and one action=parse request every 30 seconds.
let afterWikiRequest = 0;
let afterWikiParse = 0;
// A rate limit (429) or a busy server (503) is waited out and retried, honouring Retry-After when it is given:
// the runners share IP addresses, so the hourly import sometimes meets a limit someone else ran into.
const wikiRetryWaits = [30_000, 60_000, 120_000];
async function wikiJson(query) {
  const contact = process.env.LIQUIPEDIA_CONTACT;
  if (!contact) throw new Error('Set LIQUIPEDIA_CONTACT to a project contact before requesting the Liquipedia API.');
  let response;
  for (let attempt = 0; ; attempt++) {
    await delay(Math.max(0, afterWikiRequest - Date.now(), query.action === 'parse' ? afterWikiParse - Date.now() : 0));
    response = await fetch(`${wiki}/api.php?${new URLSearchParams(query)}`, {
      headers: {'User-Agent': `DLPRO/1.0 (${contact})`, 'Accept-Encoding': 'gzip'},
      signal: AbortSignal.timeout(35_000),
    });
    afterWikiRequest = Date.now() + 2100;
    if (query.action === 'parse') afterWikiParse = Date.now() + 30_500;
    if (![429, 503].includes(response.status) || attempt >= wikiRetryWaits.length) break;
    const retryAfter = response.headers.get('Retry-After');
    const asked = /^\d+$/.test(retryAfter ?? '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '') - Date.now();
    const wait = Number.isFinite(asked) && asked > 0 ? Math.min(asked, 300_000) : wikiRetryWaits[attempt];
    await response.body?.cancel();
    console.warn(`Liquipedia API returned HTTP ${response.status}; retrying in ${Math.round(wait / 1000)} s.`);
    afterWikiRequest = Math.max(afterWikiRequest, Date.now() + wait);
  }
  if (!response.ok) throw new Error(`Liquipedia API returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.error) throw new Error(result.error.info ?? 'Liquipedia API request failed.');
  return result;
}

function keepRevisions(response) {
  if (!Array.isArray(response.query?.pages)) throw new Error('Liquipedia did not return event revisions.');
  for (const page of response.query.pages) if (!page.missing && page.revisions?.length && !isExcludedTitle(page.title)) pagesByTitle.set(page.title, page);
}

async function readRevisions(titles) {
  titles = titles.filter(title => !isExcludedTitle(title));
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
  // Portal:Tournaments lists upcoming and ongoing events: saved for the Pro Hub's Upcoming tab, and read here
  // so their brackets (and so their scheduled series) are kept as soon as Liquipedia lists the teams.
  const portal = await wikiJson({action: 'parse', page: 'Portal:Tournaments', prop: 'text', format: 'json', formatversion: '2'});
  if (typeof portal.parse?.text !== 'string') throw new Error('Liquipedia tournament portal is unavailable.');
  const scheduled = [...new Map(portalTournaments(portal.parse.text).filter(inPortalScope)
    .map(({status, ...tournament}) => [tournament.title, tournament])).values()]
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
  await writeJSON(upcomingPath, `${JSON.stringify(scheduled, null, 2)}\n`);
  const titles = new Set([...tournamentIndex(index.parse.text), ...scheduled.map(tournament => tournament.title), ...recentEditions(58, ['NA', 'EU']),
    'JAMRAVE/1', '1win tourney deadlock/05', 'BUBCUP/2026/October',
    'EGB Deadlock Cup/2', 'EGB Deadlock Cup/1']);
  if (historical) for (const game of registry) if (game.liquipedia?.title) titles.add(game.liquipedia.title);
  await readRevisions([...titles]);
}

for (const page of pagesByTitle.values()) {
  if (/\/(group stage|playoffs|results|qualifiers?)$/i.test(page.title)) continue;
  for (const stage of wikiTournament(page).stages) stageParents.set(stage, page.title);
}
if (!snapshotPath) await readRevisions([...stageParents.keys()].filter(title => !pagesByTitle.has(title)));

// Each tournament's bracket layouts (brackets, match lists, group standings), so event pages can draw them
// before teams are known. Pages read this run replace their tournament's saved layouts; the rest are kept.
const structures = await readJSON(structuresPath).catch(() => ({}));
const readStructures = new Map();
for (const page of pagesByTitle.values()) {
  const stages = wikiStructure(page);
  if (!stages.length) continue;
  const parent = stageParents.get(page.title) ?? page.title.replace(/\/(group stage|playoffs|results|(?:open |closed )?qualifiers?)$/i, '');
  readStructures.set(parent, [...readStructures.get(parent) ?? [], {page: page.title, stages}]);
}
const firstDay = ({stages}) => stages.flatMap(stage => [...stage.rounds?.flatMap(round => round.matches) ?? [], ...stage.matches ?? []])
  .map(match => match.date ?? '9999').sort()[0] ?? '9999';
for (const [parent, pages] of readStructures) structures[parent] = pages.sort((a, b) => firstDay(a).localeCompare(firstDay(b)) || a.page.localeCompare(b.page));
await writeJSON(structuresPath, `${JSON.stringify(Object.fromEntries(Object.entries(structures).sort(([a], [b]) => a.localeCompare(b))))}\n`);

function draftPart(fields, team, group) {
  const keys = [...fields.keys()].filter(key => new RegExp(`^t${team}${group}\\d+$`).test(key) && fields.get(key))
    .sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
  const ids = keys.map(key => names.get(fields.get(key).toLowerCase()));
  return keys.length && ids.every(Boolean) ? ids : null;
}

const sideNames = ['amber', 'sapphire'];
function bracketDuration(game) {
  const length = game.map.get('length')?.split(':').map(Number);
  return correctedDurations[game.listedId] ?? (length?.length === 2 && length.every(Number.isFinite)
    ? length[0] * 60 + length[1] : undefined);
}

function listedSide(game, team) {
  return correctedSides[game.listedId]?.[team - 1] ?? game.map.get(`team${team}side`)?.toLowerCase();
}

// A map awarded by bracket advantage (or forfeit) was never played, so it has no replay to find.
const awardedWithoutPlay = map => [...map].some(([key, value]) => key !== 'vod' && /\b(?:advantage|walkover|forfeit|default win)\b/i.test(value));

function mapIdentity(game) {
  return {
    ...(awardedWithoutPlay(game.map) ? {advantage: true} : {}),
    game: game.game, winner: game.winner, listedId: game.listedId, matchId: bracketMatchId(game),
    duration: bracketDuration(game), picks: [1, 2].map(team => draftPart(game.map, team, 'h')),
    sides: [1, 2].map(team => {
      const index = sideNames.indexOf(listedSide(game, team));
      return index === -1 ? null : index;
    }),
  };
}

function validatedEvent(candidate, id, metadata, archived) {
  const raw = metadata.match_info;
  const {map, teams: listedTeams, winner, edition} = candidate;
  if (!raw || String(raw.match_id) !== id || raw.players?.length !== 12 || raw.match_outcome !== 0 ||
      ![0, 1].includes(raw.winning_team) || !Number.isFinite(raw.start_time) || raw.start_time < proArchiveStartSeconds ||
      !Number.isFinite(raw.duration_s) || raw.duration_s <= 0) throw new Error('Incomplete, aborted, or out-of-range game metadata.');
  const teams = listedTeams.map(name => teamName(seriesOverrides[id]?.[name] ?? name));
  if (teams[0] === teams[1]) throw new Error('Bracket lists the same team on both sides.');
  // The replay's own lineups: each listed team's side, when both field three rostered players on opposite sides.
  const roster = rosterSides(raw.players, teams, accountTeams);
  if (roster && roster[winner - 1] !== raw.winning_team) throw new Error('The listed winner lost this replay.');
  // Liquipedia's side labels, length and draft are hand-entered and sometimes wrong. When the replay's rosters
  // confirm the listed teams and winner at the scheduled time, keep the game, trust the replay, and note the
  // disagreement. Without that confirmation, any disagreement still rejects the listed ID.
  const confirmed = Boolean(roster) && inTournamentWindow({startTime: raw.start_time}, candidate);
  const discrepancies = [];
  const disagree = (kind, message) => {
    if (!confirmed) throw new Error(message);
    discrepancies.push(kind);
  };
  const sideFromWiki = listedSide(candidate, winner);
  if (sideNames.includes(sideFromWiki) && sideNames[raw.winning_team] !== sideFromWiki) disagree('sides', 'Winning side disagrees with Liquipedia.');
  const length = bracketDuration(candidate);
  if (Number.isFinite(length) && Math.abs(raw.duration_s - length) > 2) disagree('length', 'Duration disagrees with Liquipedia.');
  const draftTeams = teams.map((name, index) => {
    const team = index + 1;
    const side = sideNames[winner === team ? raw.winning_team : 1 - raw.winning_team];
    let picks = draftPart(map, team, 'h');
    const bans = draftPart(map, team, 'b');
    const actual = raw.players.filter(player => player.team === sideNames.indexOf(side)).map(player => player.hero_id);
    if (actual.length !== 6) throw new Error(`Draft disagrees for ${name}.`);
    if (picks?.some(pick => !actual.includes(pick))) {
      disagree('draft', `Draft disagrees for ${name}.`);
      picks = actual;
    }
    return {name, side, picks, bans, firstRoundBans: edition && bans?.length >= 2 ? bans.slice(0, 2) : undefined};
  });
  const vod = candidate.vod?.replace(/^(https:\/\/youtu\.be\/[\w-]+)&t=/, '$1?t=');
  return {
    ...archived, id, name: candidate.name, ...(edition ? {edition} : {}),
    date: proGameDate(candidate, raw.start_time), region: candidate.region, stage: candidate.stage, game: candidate.game,
    teams, winnerName: teams[winner - 1], sourceUrl: candidate.sourceUrl,
    series: {id: existingSeries.get(candidate.seriesId) ?? candidate.seriesId, bestOf: candidate.bestOf, teams, sourceUrl: candidate.sourceUrl},
    liquipedia: {title: candidate.title, revision: candidate.revision, matchId: candidate.listedId, patch: candidate.patch, vod,
      ...(discrepancies.length ? {discrepancies: [...new Set(discrepancies)]} : {})},
    draft: {teams: draftTeams},
  };
}

const existingSeries = new Map();
const incoming = [];
const prizes = new Map(Object.entries(savedPrizes));
for (const page of pagesByTitle.values()) {
  const parentTitle = stageParents.get(page.title) ?? page.title.replace(/\/(group stage|playoffs|results|qualifiers?)$/i, '');
  const parent = parentTitle === page.title ? undefined : pagesByTitle.get(parentTitle);
  const result = wikiTournament(page, parent);
  if (result.prize) {
    const previous = prizes.get(result.tournamentTitle);
    prizes.set(result.tournamentTitle, {...result.prize, format: result.prize.format ?? previous?.format});
  }
  if (!result.series.length) continue;
  incoming.push(...result.series.filter(series => series.scheduled >= proArchiveStart && !isApacEvent(series)));
  coverage.sourcePages++;
  coverage.withoutIds += result.missingIds;
  for (const game of result.games) {
    const saved = byId.get(bracketMatchId(game));
    if (saved?.series?.id && (!saved.liquipedia?.title || saved.liquipedia.title === game.title)) {
      existingSeries.set(game.seriesId, saved.series.id);
    }
  }
}
if (!coverage.sourcePages) throw new Error('Liquipedia returned no tournament brackets.');

const archivedIds = new Set(registry.map(game => game.id));
const scrimCandidates = [...new Map([...scrims.matches, ...review].map(match => [match.id, match])).values()]
  .filter(match => !archivedIds.has(match.id));
const existingBrackets = new Map(savedBrackets.filter(series => !isApacEvent(series)).map(series => [series.id, series]));
const recoveryCounts = new Map();
const candidates = [];
for (const series of incoming) {
  const id = existingSeries.get(series.seriesId) ?? series.seriesId;
  const correctedTeams = series.games.map(game => seriesOverrides[bracketMatchId(game)]).find(Boolean);
  const teams = series.teams.map(name => teamName(correctedTeams?.[name] ?? name));
  const bracket = {id, title: series.title, teams, bestOf: series.bestOf,
    name: series.name, edition: series.edition, region: series.region, stage: series.stage, date: series.date, sourceUrl: series.sourceUrl,
    scheduled: series.scheduled, scheduledAt: series.scheduledAt,
    games: [], ...(series.reservedIds.length ? {reservedIds: series.reservedIds} : {})};
  const previous = existingBrackets.get(id);
  for (const game of series.games) {
    const identity = mapIdentity(game);
    const savedMap = previous?.games.find(map => map.game === identity.game);
    if (!identity.matchId && savedMap?.verified) identity.matchId = savedMap.matchId;
    const archive = byId.get(identity.matchId);
    if (archive?.liquipedia?.title && archive.liquipedia.title !== game.title) continue;
    identity.verified = Boolean(archive && (archive.liquipedia?.revision === game.revision || archive.game === game.game));
    if (!identity.verified && savedMap?.issue && savedMap.listedId === identity.listedId) identity.issue = savedMap.issue;
    bracket.games.push(identity);
    if (identity.matchId) coverage.publishedIds++;
    if (mode === '--brackets-only' || (!mode && !snapshotPath && !archive)) continue;
    const possible = !identity.verified
      ? scrimCandidates.filter(match => exactBracketMap(match, bracket, identity))
      : [];
    if (possible.length === 1) recoveryCounts.set(possible[0].id, (recoveryCounts.get(possible[0].id) ?? 0) + 1);
    if (archive?.liquipedia?.revision !== game.revision && (identity.matchId || possible.length === 1)) {
      candidates.push({game, identity, suggestedId: possible.length === 1 ? possible[0].id : undefined});
    }
  }
  existingBrackets.set(id, bracket);
}

console.log(`Found ${coverage.publishedIds} published match IDs across ${coverage.sourcePages} source pages.`);
const updated = new Map();
const newRaw = new Map();
async function verify(game, id) {
  const metadata = await readJSON(`lib/data/raw/${id}.json`).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return gameMetadata(id);
  });
  try {
    const event = validatedEvent(game, id, metadata, byId.get(id));
    return {event, metadata};
  } catch (error) {
    error.invalidMetadata = true;
    throw error;
  }
}
for (let index = 0; index < candidates.length; index += 4) {
  await Promise.all(candidates.slice(index, index + 4).map(async ({game, identity, suggestedId}) => {
    const ids = new Set([identity.matchId, recoveryCounts.get(suggestedId) === 1 ? suggestedId : null]);
    ids.delete(null);
    ids.delete(undefined);
    for (const id of ids) {
      try {
        const {event, metadata} = await verify(game, id);
        if (updated.has(id)) continue;
        identity.matchId = id;
        identity.verified = true;
        delete identity.issue;
        updated.set(id, event);
        if (!byId.has(id)) newRaw.set(id, metadata);
        return;
      } catch (error) {
        const failures = error.invalidMetadata ? coverage.rejected : coverage.unavailable;
        failures.push({id, event: game.name, reason: error.message});
        // Shown on the series card: the listed replay is missing, or it doesn't match Liquipedia's result.
        if (identity.issue !== 'rejected') identity.issue = error.invalidMetadata ? 'rejected' : 'unavailable';
      }
    }
  }));
}

if (newRaw.size) await storeNewMatches(newRaw);
const archive = [...registry.map(match => updated.get(match.id) ?? match), ...[...newRaw.keys()].sort((a, b) => Number(a) - Number(b)).map(id => updated.get(id))];
const serialized = JSON.stringify(archive, null, 2) + '\n';
if (await readFile(registryPath, 'utf8') !== serialized) await writeJSON(registryPath, serialized);
const brackets = [...existingBrackets.values()].sort((a, b) => a.id.localeCompare(b.id));
const bracketSnapshot = JSON.stringify(brackets) + '\n';
if (await readFile(bracketsPath, 'utf8') !== bracketSnapshot) await writeJSON(bracketsPath, bracketSnapshot);
const prizeSnapshot = JSON.stringify(Object.fromEntries([...prizes].sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n';
if (await readFile(prizesPath, 'utf8') !== prizeSnapshot) await writeJSON(prizesPath, prizeSnapshot);
// Spellings come from Liquipedia's own names (before this run canonicalised them); saved ones are kept so a
// team stays merged after every stored copy of its name has been rewritten to one spelling.
const spellings = {...savedSpellings, ...teamSpellings([
  ...incoming.flatMap(series => series.teams), ...savedBrackets.flatMap(series => series.teams), ...registry.flatMap(game => game.teams),
])};
const spellingSnapshot = JSON.stringify(Object.fromEntries(Object.entries(spellings).sort(([a], [b]) => a.localeCompare(b))), null, 2) + '\n';
if (await readFile(spellingsPath, 'utf8').catch(() => '') !== spellingSnapshot) await writeJSON(spellingsPath, spellingSnapshot);
console.log(`Verified ${newRaw.size} new games and updated ${updated.size - newRaw.size} saved games.`);
console.log(JSON.stringify(coverage, null, 2));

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
