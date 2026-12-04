import {mkdir, readFile, rename, writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {inventoryAt, normalizeMatch, tierThreeOrder} from '../lib/deadlock.mjs';
import {createTeamIdentity} from '../lib/team-identity.mjs';
import {isApacEvent} from '../lib/pro-collection.mjs';
import {reconcileScrims} from '../lib/competitive-classification.mjs';
import {
  collectScrims, mergeDirectoryRosters, registeredScrimTeams, rosterWindowSeconds, scrimLookbackSeconds, scrimPageSize, scrimQuery,
} from '../lib/scrim-collection.mjs';

const read = async path => JSON.parse(await readFile(path, 'utf8'));
const output = 'lib/data/scrims.json';
const detailDirectory = 'public/data/scrims';
const playersPath = 'lib/data/scrim-players.json';
const reviewPath = 'lib/data/scrim-review.json';
const reconcileOnly = process.argv.includes('--reconcile-only');
const [archive, catalog, directory, official, playerNames, previous, brackets, previousReview, registry, spellings] = await Promise.all([
  read('lib/data/events.json'), read('lib/data/catalog.json'),
  read('lib/data/team-directory.json'), read('lib/data/team-official-series.json'), read(playersPath),
  read(output).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {teams: [], matches: []};
  }),
  read('lib/data/official-brackets.json'), read(reviewPath), read('lib/data/registry.json'),
  read('lib/data/team-names.json').catch(() => ({})),
]);

async function getJson(path, {allowEmpty = false} = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`https://api.deadlock-api.com${path}`, {
      headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(45_000),
    });
    if (response.ok) return response.json();
    if (allowEmpty && response.status === 404 && (await response.json().catch(() => null))?.error === 'No matches found') return [];
    if (attempt < 2 && [429, 503].includes(response.status)) {
      const retryAfter = response.headers.get('Retry-After');
      const wait = /^\d+$/.test(retryAfter ?? '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
      if (Number.isFinite(wait) && wait <= 60_000) {
        await response.body?.cancel();
        await delay(Math.max(0, wait) + 1000);
        continue;
      }
    }
    throw new Error(`Deadlock API returned ${response.status} during the scrim refresh.`);
  }
}

const {name: currentTeamName} = createTeamIdentity(directory, spellings);
const apacTeams = new Set(registry.filter(isApacEvent).flatMap(game => game.teams.map(currentTeamName)));
for (const name of registry.filter(game => !isApacEvent(game)).flatMap(game => game.teams.map(currentTeamName))) apacTeams.delete(name);
const end = Math.floor(Date.now() / 1000);
// Every team with a recent official game in any non-APAC tournament, not only Night Shift, so EU teams
// that play 1win, EGB and similar cups are tracked too. Hand-listed players join their directory team.
const recentOfficialGames = archive.filter(({event, startTime}) => !isApacEvent(event) && startTime >= end - rosterWindowSeconds);
const teams = mergeDirectoryRosters(registeredScrimTeams(recentOfficialGames, currentTeamName), directory)
  .filter(team => !apacTeams.has(team.name));
const accounts = [...new Set(teams.flatMap(team => team.players.map(player => player.accountId)))];
const rows = [];
const start = end - scrimLookbackSeconds;
for (let index = 0; !reconcileOnly && index < accounts.length; index += 40) {
  const group = accounts.slice(index, index + 40);
  let beforeId;
  while (true) {
    const query = scrimQuery(group, start, end, beforeId);
    const page = await getJson(`/v1/matches/metadata?${query}`, {allowEmpty: true});
    if (!Array.isArray(page)) throw new Error('Expected a list of private lobbies from Deadlock API.');
    rows.push(...page);
    if (page.length < scrimPageSize) break;
    const oldestId = Math.min(...page.map(match => match.match_id));
    if (!Number.isSafeInteger(oldestId) || oldestId <= 1 || (beforeId !== undefined && oldestId > beforeId)) {
      throw new Error('Deadlock API did not advance past the previous private lobby page.');
    }
    beforeId = oldestId - 1;
  }
}

const archiveIds = registry.map(game => String(game.id));
const officialIds = official.flatMap(series => series.matches);
const savedIds = new Set(archiveIds);
const knownOfficial = [...archiveIds, ...officialIds];
const previousMatches = [...previousReview, ...previous.matches].filter(match =>
  match.sides.every(side => !side.name || !apacTeams.has(currentTeamName(side.name))))
  .map(match => ({...match, sides: match.sides.map(side => ({
    ...side, name: side.name && currentTeamName(side.name),
  }))}));
const collected = collectScrims({rows, teams, archivedIds: knownOfficial, catalog, previous: previousMatches});
const activeBrackets = brackets.filter(bracket => !isApacEvent(bracket))
  .map(bracket => ({...bracket, teams: bracket.teams.map(currentTeamName)}));
const {scrims: screened, review: pending} = reconcileScrims(collected, activeBrackets, knownOfficial);
const priorPublished = new Set(previous.matches.map(match => match.id));
const matches = reconcileOnly ? screened.filter(match => priorPublished.has(match.id)) : screened;
const review = reconcileOnly ? [...pending, ...screened.filter(match => !priorPublished.has(match.id))] : pending;
if (reconcileOnly) console.warn('Tournament scan unavailable. Existing scrims were rechecked and new scrims were held.');
for (const game of review) console.warn(`Private match ${game.id} is held for tournament verification.`);
const detailIds = [...new Set([...matches.map(match => match.id), ...officialIds.filter(id => !savedIds.has(id))])];
await mkdir(detailDirectory, {recursive: true});
const rosterNames = new Map(teams.flatMap(team => team.players.map(player => [player.accountId, player.name])));
const details = new Map();

async function loadDetails(id) {
  const file = `${detailDirectory}/${id}.json`;
  try {
    return {file, detail: await read(file), exists: true};
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const raw = await getJson(`/v1/matches/${id}/metadata?is_custom=true&disable_steam=true`);
  const detail = normalizeMatch(raw, catalog, [], {
    kind: 'scrim',
    name: 'Scrim',
    sourceUrl: `https://api.deadlock-api.com/v1/matches/${id}/metadata`,
  });
  if (detail.id !== id || detail.players.length !== 12) {
    throw new Error('Incomplete private-lobby metadata.');
  }
  return {file, detail, exists: false};
}

for (let index = 0; index < detailIds.length; index += 4) {
  const batch = detailIds.slice(index, index + 4);
  const results = await Promise.allSettled(batch.map(loadDetails));
  for (const [index, result] of results.entries()) {
    const id = batch[index];
    if (result.status === 'fulfilled') details.set(id, result.value);
    else console.warn(`Match ${id} details will be retried: ${result.reason.message}`);
  }
}

const missing = [...new Set([...details.values()].flatMap(({detail}) => detail.players.map(player => player.accountId)))]
  .filter(id => Number.isSafeInteger(id) && id > 0 && !rosterNames.has(id) && !playerNames[id]);
const originalNames = JSON.stringify(playerNames);
for (let index = 0; index < missing.length; index += 50) {
  const ids = missing.slice(index, index + 50);
  try {
    const profiles = await getJson(`/v1/players/steam?account_ids=${ids.join(',')}`);
    for (const profile of profiles) {
      if (ids.includes(profile.account_id) && typeof profile.personaname === 'string' && profile.personaname.trim()) {
        playerNames[profile.account_id] = profile.personaname.trim();
      }
    }
  } catch (error) {
    console.warn(`Some player names will be retried: ${error.message}`);
  }
}

async function writeJson(file, value, indentation) {
  await writeFile(`${file}.tmp`, JSON.stringify(value, null, indentation) + '\n');
  await rename(`${file}.tmp`, file);
}

if (JSON.stringify(playerNames) !== originalNames) await writeJson(playersPath, playerNames, 2);
for (const {file, detail, exists} of details.values()) {
  let changed = !exists;
  for (const player of detail.players) {
    const name = rosterNames.get(player.accountId) ?? playerNames[player.accountId];
    if (!name || name === player.name) continue;
    player.name = name;
    changed = true;
  }
  if (changed) await writeJson(file, detail);
}

const officialByMatch = new Map(official.flatMap(series => series.matches.map((id, index) => [id, {series, game: index + 1}])));
const scrimsById = new Map(matches.map(match => [match.id, match]));
const competitive = [...details.values()].flatMap(({detail}) => {
  const {id, startTime, duration, winner} = detail;
  const scrim = scrimsById.get(id);
  const entry = officialByMatch.get(id);
  const teamNames = scrim?.sides.map(side => side.name ?? 'Opponents') ?? [0, 1].map(side =>
    side === winner ? entry?.series.winner : entry?.series.teams.find(name => name !== entry.series.winner));
  if (!teamNames.every(Boolean)) return [];
  const event = entry ? {name: entry.series.event, stage: entry.series.stage, game: entry.game, teamNames}
    : {name: 'Scrim', stage: '', teamNames};
  const players = detail.players.map(({purchases, ...player}) => {
    const {slot, team, accountId, name, heroId, hero, image, kills, deaths, assists, netWorth, damage, healing, objectiveDamage, mvp} = player;
    return {
      slot, team, accountId, name, heroId, hero, image, kills, deaths, assists, netWorth, damage, healing, objectiveDamage, mvp,
      build: {healing, items: inventoryAt({purchases}, duration).slice(0, 12), skills: tierThreeOrder(player)},
    };
  });
  return [{kind: entry ? 'pro' : 'scrim', id, startTime, duration, winner, event, detailUrl: `/data/scrims/${id}.json`, players}];
}).sort((a, b) => b.startTime - a.startTime);
const competitivePath = 'lib/data/competitive-games.json';
const serialized = JSON.stringify(competitive) + '\n';
const existing = await readFile(competitivePath, 'utf8').catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
if (serialized !== existing) await writeJson(competitivePath, competitive);

if (JSON.stringify(review) !== JSON.stringify(previousReview)) await writeJson(reviewPath, review);

const snapshot = {teams, matches};
if (JSON.stringify(previous) !== JSON.stringify(snapshot)) {
  await writeJson(output, snapshot, 2);
}
console.log(`Scrims: ${teams.length} registered teams, ${accounts.length} players, ${matches.length} qualifying matches.`);
