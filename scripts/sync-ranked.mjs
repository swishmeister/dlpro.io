import {isApacEvent} from '../lib/pro-collection.mjs';
import fs from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {
  isSteamPost, makeRankedSnapshot, mergeRankedBans, mergeRankedSnapshots, overlapSeconds, pageSize, rankedBans, rankedPatches,
  rankedQuery, rollingWindowSeconds, steamEventsUrl, steamUpdatePosts, trackedRoster, visualUpdateNotes, visualUpdatesWithPosts,
  windowSeconds, withSteamPosts,
} from '../lib/ranked-collection.mjs';

const [option, patchId, ...extra] = process.argv.slice(2);
const incremental = option === '--incremental';
if (extra.length || (option === '--patch' ? !patchId : Boolean(patchId) || (option !== undefined && !incremental))) {
  throw new Error('Usage: node scripts/sync-ranked.mjs [--patch <published UTC timestamp> | --incremental]');
}

const read = async path => JSON.parse(await fs.readFile(path, 'utf8'));
const [events, catalog] = await Promise.all([read('lib/data/events.json'), read('lib/data/catalog.json')]);
const roster = trackedRoster(events.filter(game => !isApacEvent(game.event) && /^Night Shift #\d+$/.test(game.event.name)));
if (!roster.length) throw new Error('No tracked accounts in the Night Shift archive.');

async function get(path, retries = 3) {
  for (let attempt = 0; ; attempt++) {
    const result = await fetch(`https://api.deadlock-api.com${path}`, {
      headers: {Accept: 'application/json'},
      signal: AbortSignal.timeout(60_000),
    });
    if (result.ok) return result.json();
    if (result.status === 404 && path.startsWith('/v1/matches/metadata?')) {
      const body = await result.json().catch(() => null);
      if (body?.error === 'No matches found') return [];
    }

    const retryAfter = result.headers.get('Retry-After');
    const wait = !retryAfter ? NaN : /^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : Date.parse(retryAfter) - Date.now();
    if (![429, 503].includes(result.status) || attempt >= retries || !Number.isFinite(wait)) {
      const error = new Error(`Deadlock API returned ${result.status}${retryAfter ? ` (Retry-After ${retryAfter})` : ''}.`);
      throw Object.assign(error, {status: result.status});
    }
    await result.body?.cancel();
    const waitMs = Math.max(0, wait) + 1000;
    console.log(`Deadlock API returned ${result.status}. Waiting ${Math.ceil(waitMs / 1000)}s before retrying.`);
    await delay(waitMs);
  }
}

async function loadMatches(accounts, start, end) {
  const matches = [];
  let beforeId;
  while (true) {
    const page = await get(`/v1/matches/metadata?${rankedQuery(accounts, start, end, beforeId)}`);
    if (!Array.isArray(page)) throw new Error('Expected a list of matches from Deadlock API.');
    matches.push(...page);
    if (page.length < pageSize) return matches;
    const oldestId = Math.min(...page.map(match => match.match_id));
    if (!Number.isSafeInteger(oldestId) || oldestId <= 1 || (beforeId !== undefined && oldestId > beforeId)) {
      throw new Error('Deadlock API did not advance past the previous match page.');
    }
    beforeId = oldestId - 1;
  }
}

async function loadBatch(accounts, start, end, rows) {
  try {
    const matches = await loadMatches(accounts, start, end);
    rows.push(...matches);
    console.log(`Retrieved ${matches.length} matches starting ${new Date(start * 1000).toISOString()}.`);
  } catch (error) {
    if ((error.status !== 504 && error.name !== 'TimeoutError') || end - start < 24 * 60 * 60) throw error;
    console.log(`Query timed out. Splitting the range starting ${new Date(start * 1000).toISOString()}.`);
    const middle = Math.floor((start + end) / 2);
    await loadBatch(accounts, start, middle, rows);
    await loadBatch(accounts, middle + 1, end, rows);
  }
}

const patchNotes = await get('/v2/patches');
const patches = rankedPatches(patchNotes);
const patchIndex = patchId ? patches.findIndex(patch => patch.id === patchId) : -1;
if (patchId && patchIndex === -1) throw new Error(`Could not confirm the publication date for patch ${patchId}.`);

async function collect(accounts, start, end) {
  const rows = [];
  const batchSeconds = 4 * 24 * 60 * 60;
  // Keep account filters bounded as the tournament archive adds new players.
  for (let index = 0; index < accounts.length; index += 40) {
    const group = accounts.slice(index, index + 40);
    for (let batchStart = start; batchStart <= end; batchStart += batchSeconds) {
      await loadBatch(group, batchStart, Math.min(end, batchStart + batchSeconds - 1), rows);
    }
  }
  return makeRankedSnapshot({rows, roster: accounts, catalog, patchNotes, start, end});
}

const file = 'lib/data/ranked.json';
const now = Math.floor(Date.now() / 1000);
const end = patchIndex > 0 ? Math.min(now, patches[patchIndex - 1].time - 1) : now;
const previous = incremental ? await read(file) : null;
const previousEnd = previous ? Math.floor(Date.parse(previous.end) / 1000) : null;
if (previous && (!Number.isFinite(previousEnd) || previousEnd > end)) throw new Error('Invalid ranked import checkpoint.');
const start = previous
  ? Math.max(end - rollingWindowSeconds, Math.floor(Date.parse(previous.start) / 1000))
  : patchIndex >= 0 ? patches[patchIndex].time : end - windowSeconds;
if (!Number.isFinite(start) || start > end) throw new Error('The patch has no valid match window yet.');
const latest = await collect(roster, previous ? Math.max(start, previousEnd - overlapSeconds) : start, end);
let snapshot = latest;
if (previous) {
  const trackedIds = new Set(previous.roster.map(player => player.id));
  const newcomers = roster.filter(player => !trackedIds.has(player.id));
  const recent = await collect(newcomers, Math.max(start, end - windowSeconds), end);
  snapshot = mergeRankedSnapshots(previous, [latest, recent], {roster, patchNotes, start, end});
} else if (patchIndex > 0) {
  // An older backfill changes the match window but the patch list still includes today's patch.
  snapshot.patches = [
    ...patches.filter(patch => patch.time <= now).map(({id, name, link}) => ({id, name, ...(link ? {link} : {})})),
    ...latest.patches.filter(patch => patch.id === 'unknown'),
  ];
}
// The API reads a match's bans some hours after it ends, often after the overlap above has passed it,
// so matches still missing bans are looked up again by id. The first run after bans were added
// fills the whole window; later runs only recheck recent matches, since an old empty list stays empty.
const banRecheckSeconds = 3 * 24 * 60 * 60;
const banCutoff = previous?.bans === undefined ? 0 : end - banRecheckSeconds;
const missingBans = [...new Set(snapshot.matches
  .filter(match => Date.parse(match.playedAt) / 1000 >= banCutoff && !snapshot.bans?.[match.matchId])
  .map(match => match.matchId))];
const foundBans = {};
for (let index = 0; index < missingBans.length; index += 100) {
  const ids = missingBans.slice(index, index + 100).join(',');
  const rows = await get(`/v1/matches/metadata?${new URLSearchParams({match_ids: ids, include_info: 'true'})}`);
  if (!Array.isArray(rows)) throw new Error('Expected a list of matches from Deadlock API.');
  for (const row of rows) {
    const banned = rankedBans(row);
    if (banned) foundBans[String(row.match_id)] = banned;
  }
}
if (missingBans.length) console.log(`Found bans for ${Object.keys(foundBans).length} of ${missingBans.length} matches missing them.`);
snapshot.bans = mergeRankedBans([snapshot.bans, foundBans], snapshot.matches);

// Visual-only updates (see visualUpdates): listed with the patch notes, never a patch of their own.
snapshot.updates = visualUpdateNotes(patchNotes).filter(update => Date.parse(update.id) / 1000 <= now);
const visualLinks = snapshot.updates.flatMap(update => update.link ? [update.link] : []);

// Each patch's Steam news post and thumbnail (the patch notes feed links older patches to the forum).
// If Steam can't be reached, patches keep the Steam post they had last run.
try {
  const result = await fetch(steamEventsUrl, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(30_000)});
  if (!result.ok) throw new Error(`Steam returned ${result.status}.`);
  const posts = steamUpdatePosts(await result.json(), visualLinks);
  if (!posts.length) throw new Error('Steam listed no update posts.');
  snapshot.patches = withSteamPosts(snapshot.patches, posts.filter(post => !visualLinks.includes(post.link)));
  snapshot.updates = visualUpdatesWithPosts(snapshot.updates, posts);
} catch (error) {
  console.warn(`Steam patch posts unavailable: ${error.message}`);
  const earlier = new Map((previous?.patches ?? []).filter(patch => isSteamPost(patch.link)).map(patch => [patch.id, patch]));
  snapshot.patches = snapshot.patches.map(patch => earlier.has(patch.id)
    ? {...patch, link: earlier.get(patch.id).link, ...earlier.get(patch.id).image ? {image: earlier.get(patch.id).image} : {}} : patch);
  const earlierImages = new Map((previous?.updates ?? []).filter(update => update.image).map(update => [update.id, update.image]));
  snapshot.updates = snapshot.updates.map(update => earlierImages.has(update.id) ? {...update, image: earlierImages.get(update.id)} : update);
}

if (previous && ['roster', 'patches', 'updates', 'matches', 'bans'].every(key => JSON.stringify(previous[key]) === JSON.stringify(snapshot[key]))) {
  console.log('Ranked data is unchanged.');
} else {
  await fs.writeFile(`${file}.tmp`, JSON.stringify(snapshot) + '\n');
  await fs.rename(`${file}.tmp`, file);
}
const appearances = snapshot.matches;
console.log(JSON.stringify({
  start: snapshot.start,
  end: snapshot.end,
  trackedAccounts: roster.length,
  activeAccounts: new Set(appearances.map(match => match.accountId)).size,
  uniqueMatches: new Set(appearances.map(match => match.matchId)).size,
  playerAppearances: appearances.length,
  matchesWithBans: Object.keys(snapshot.bans).length,
}, null, 2));
