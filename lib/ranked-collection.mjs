import {getTopObjectiveDamage, normalizeMatch} from './deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor, leaderStats, metadataPlayerStats} from './match-leaders.mjs';

export const windowSeconds = 72 * 60 * 60;
export const rollingWindowSeconds = 30 * 24 * 60 * 60;
export const overlapSeconds = 6 * 60 * 60;
export const pageSize = 500;

export function trackedRoster(events) {
  const players = new Map();
  for (const event of [...events].sort((a, b) => b.startTime - a.startTime)) {
    for (const player of event.players) {
      if (!Number.isSafeInteger(player.accountId) || player.accountId <= 0 || players.has(player.accountId)) continue;
      players.set(player.accountId, {id: player.accountId, name: player.name});
    }
  }
  return [...players.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}

/** Each tracked account's region (NA, EU, ...): the region of the latest event it played in. */
export function playerRegions(events) {
  const regions = new Map();
  for (const game of [...events].sort((a, b) => b.startTime - a.startTime)) {
    const region = game.event?.region;
    if (!region) continue;
    for (const player of game.players ?? []) if (Number.isSafeInteger(player.accountId) && !regions.has(player.accountId)) regions.set(player.accountId, region);
  }
  return regions;
}

/** The snapshot with each roster player's region where known (see playerRegions), for the region filter. */
export function withPlayerRegions(snapshot, events) {
  const regions = playerRegions(events);
  return {...snapshot, roster: snapshot.roster.map(player => regions.has(player.id) ? {...player, region: regions.get(player.id)} : player)};
}

export function rankedQuery(roster, start, end, beforeId) {
  const query = new URLSearchParams({
    account_ids: roster.map(player => player.id).join(','),
    min_unix_timestamp: String(start),
    max_unix_timestamp: String(end),
    game_mode: 'normal',
    match_mode: 'ranked',
    include_info: 'true',
    include_player_info: 'true',
    only_filtered_players: 'false',
    include_player_items: 'true',
    include_player_final_stats: 'true',
    extra_player_columns: 'mvp_rank',
    limit: String(pageSize),
    order_by: 'match_id',
    order_direction: 'desc',
  });
  if (beforeId !== undefined) query.set('max_match_id', String(beforeId));
  return query;
}

function unixTime(value) {
  if (typeof value === 'number') return value;
  return Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? value.replace(' ', 'T') + 'Z'
    : value) / 1000;
}

/* Small follow-up patches folded into the patch before them, so a few-line hotfix doesn't split
   the stats. Key: the follow-up's publish time (its patch id). Value: the patch it joins, with the
   name to show for the combined patch. */
export const combinedPatches = {
  '2026-11-28T02:33:46Z': {into: '2026-11-26T17:21:48Z', name: 'Minor Updates - 11-26 & 11-27-2026'},
  '2026-11-30T15:23:43Z': {into: '2026-11-30T02:04:28Z', name: 'Minor Updates - 11-29 & 11-30-2026'},
};
const foldedPatch = id => Object.hasOwn(combinedPatches, id);

/* Updates with no gameplay changes (seasonal visuals, cosmetics). They are listed with the patch notes
   but never start a patch, so their stats stay with the patch before them. Key: the update's publish
   time (its pub_date in the patch notes feed). Value: the name to show, or {} for the feed's title. */
export const visualUpdates = {
  '2026-12-10T20:23:21Z': {}, // Holiday Greetings from NYC: seasonal visuals only
};
const visualUpdate = id => Object.hasOwn(visualUpdates, id);

/** The visual-only updates in the patch notes feed, newest first, as {id, name, link?}. */
export function visualUpdateNotes(patchNotes) {
  return patchNotes.filter(patch => visualUpdate(patch.pub_date))
    .map(patch => ({id: patch.pub_date, name: visualUpdates[patch.pub_date].name ?? patch.title.trim(), time: unixTime(patch.pub_date),
      ...postFields(typeof patch.link === 'string' && /^https:\/\//.test(patch.link) ? patch.link : undefined)}))
    .filter(patch => Number.isFinite(patch.time))
    .sort((a, b) => b.time - a.time)
    .map(({id, name, link}) => ({id, name, ...postFields(link)}));
}
/** A patch's Steam images, from a post or an earlier copy of the patch, each left out when unknown: image (the
    16:9 thumbnail), banner (the wide title image) and slides (the images in the post's text). */
export const postImages = source => ({...source?.image ? {image: source.image} : {}, ...source?.banner ? {banner: source.banner} : {},
  ...source?.slides?.length ? {slides: source.slides} : {}});
/* A patch's Steam post link and images, each left out when unknown. */
const postFields = (link, images) => ({...link ? {link} : {}, ...postImages(images)});
/* Each of a patch's images, falling back to an earlier copy's where the newer one has none. */
const keptImages = (newer, earlier) => ({image: newer.image ?? earlier?.image, banner: newer.banner ?? earlier?.banner,
  slides: newer.slides ?? earlier?.slides});
/* The combined name, used only when the follow-up patch is among the known patch ids. */
const combinedName = (id, knownIds) => Object.entries(combinedPatches)
  .find(([folded, entry]) => entry.into === id && knownIds.has(folded))?.[1].name;

/* A patch's announcement post, when the patch notes give one (Steam news posts do). A combined patch
   links to its newest post, the follow-up. */
function patchLink(id, patchNotes) {
  const folded = Object.entries(combinedPatches).find(([, entry]) => entry.into === id)?.[0];
  const post = (folded && patchNotes.find(patch => patch.pub_date === folded)) || patchNotes.find(patch => patch.pub_date === id);
  return typeof post?.link === 'string' && /^https:\/\//.test(post.link) ? post.link : undefined;
}

/* Each patch's Steam news post and thumbnail. The patch notes feed links older patches to their forum
   thread, so patches are matched to Deadlock's Steam events (one request lists them all, see
   steamEventsUrl): the post link, and the capsule image Valve sets on it (minor updates share one; big
   updates get their own). Patches with no Steam post keep the feed's link. */
export const deadlockSteamClan = 45164767;
const deadlockAppId = 1422450;
const clanSteamIdBase = 103582791429521408n;
export const steamEventsUrl = `https://store.steampowered.com/events/ajaxgetadjacentpartnerevents/?${new URLSearchParams({
  clan_accountid: String(deadlockSteamClan), appid: String(deadlockAppId), count_before: '0', count_after: '100', lang_list: '0'})}`;
export const isSteamPost = link => /^https:\/\/store\.steampowered\.com\/news\/app\/\d+\/view\/\d+$/.test(link ?? '');

/** An image URL of a Steam event, or undefined: its capsule (the 16:9 thumbnail) or its title image (a wide
    1920×622 banner, without text). */
function steamEventImage(event, field = 'localized_capsule_image') {
  let data;
  try { data = JSON.parse(event.jsondata); } catch { return undefined; }
  const file = data?.[field]?.find(entry => typeof entry === 'string' && entry);
  if (!/^[0-9a-f]{40}\.(?:png|jpe?g|webp|gif)$/.test(file ?? '')) return undefined;
  return `https://clan.fastly.steamstatic.com/images/${deadlockSteamClan}/${file}`;
}

/** The images in a Steam event's post text ([img] tags on Valve's image host), in order, at most 8. */
function steamPostSlides(event) {
  const body = typeof event.announcement_body?.body === 'string' ? event.announcement_body.body : '';
  const files = [...body.matchAll(/\[img[^\]]*\]\s*\{STEAM_CLAN_LOC_IMAGE\}\/(\d+\/[0-9a-f]{40}\.(?:png|jpe?g|webp|gif))\s*\[\/img\]/gi)]
    .map(match => `https://clan.fastly.steamstatic.com/images/${match[1]}`);
  return [...new Set(files)].slice(0, 8);
}

/** Deadlock's own update posts from a Steam events response, as {name, time, link, image, banner, slides}. Posts whose
    link is in alsoLinks are kept whatever their name (visual updates are often not titled "update"). */
export function steamUpdatePosts(response, alsoLinks = []) {
  const events = Array.isArray(response?.events) ? response.events : [];
  return events.flatMap(event => {
    let clan;
    try { clan = BigInt(event.clan_steamid) - clanSteamIdBase; } catch { return []; }
    const name = typeof event.event_name === 'string' ? event.event_name.trim() : '';
    if (clan !== BigInt(deadlockSteamClan) || !/^\d+$/.test(event.gid ?? '')) return [];
    const link = `https://store.steampowered.com/news/app/${deadlockAppId}/view/${event.gid}`;
    if (!/\b(?:update|patch|hotfix)\b/i.test(name) && !alsoLinks.includes(link)) return [];
    return [{name, time: Number(event.rtime32_start_time), link,
      ...postImages({image: steamEventImage(event), banner: steamEventImage(event, 'localized_title_image'), slides: steamPostSlides(event)})}];
  });
}

/** Visual updates with the thumbnail of their Steam post, matched by link only: one must never take a
    nearby gameplay patch's post. */
export function visualUpdatesWithPosts(updates, posts) {
  return updates.map(update => {
    const post = update.link && posts.find(entry => entry.link === update.link);
    return post ? {...update, ...postImages(post)} : update;
  });
}

/** The Steam post for a patch: by the newest MM-DD-YYYY date in its name (a combined patch's follow-up;
    none if no post has that date), else the same title, else an update posted within two days of it. */
export function steamPostFor(patch, posts) {
  const date = patch.name.match(/\d{2}-\d{2}-\d{4}/g)?.at(-1);
  if (date) return posts.find(post => post.name.includes(date));
  const titled = posts.find(post => post.name.toLowerCase() === patch.name.toLowerCase());
  if (titled) return titled;
  const folded = Object.entries(combinedPatches).find(([, entry]) => entry.into === patch.id)?.[0];
  const time = unixTime(folded ?? patch.id);
  const near = posts.filter(post => Math.abs(post.time - time) <= 2 * 24 * 60 * 60)
    .sort((a, b) => Math.abs(a.time - time) - Math.abs(b.time - time))[0];
  return near;
}

/** The patches with their Steam post link and thumbnail where they have one. */
export function withSteamPosts(patches, posts) {
  return patches.map(patch => {
    if (patch.id === 'unknown') return patch;
    const post = steamPostFor(patch, posts);
    return post ? {...patch, ...postFields(post.link, post)} : patch;
  });
}

export function rankedPatches(patchNotes) {
  const known = new Set(patchNotes.map(patch => patch.pub_date));
  return patchNotes
    .filter(patch => /\b(?:update|patch|hotfix)\b/i.test(patch.title) && !foldedPatch(patch.pub_date) && !visualUpdate(patch.pub_date))
    .map(patch => ({id: patch.pub_date, name: combinedName(patch.pub_date, known) ?? patch.title.trim(), time: unixTime(patch.pub_date),
      ...postFields(patchLink(patch.pub_date, patchNotes))}))
    .filter(patch => Number.isFinite(patch.time))
    .sort((a, b) => b.time - a.time);
}

export function makeRankedSnapshot({rows, roster, catalog, patchNotes, end, start = end - windowSeconds}) {
  const byAccount = new Map(roster.map(player => [player.id, player]));
  const publishedPatches = rankedPatches(patchNotes).filter(patch => patch.time <= end);
  let hasUnknownPatch = false;
  const matches = new Map();
  const bans = {};

  for (const row of rows) {
    const time = unixTime(row.start_time);
    if (!(time >= start && time <= end) || row.match_mode !== 'Ranked' || row.game_mode !== 'Normal') continue;
    if (row.match_outcome !== 'TeamWin' || row.not_scored || !['Team0', 'Team1'].includes(row.winning_team)) continue;

    const patch = publishedPatches.find(candidate => candidate.time <= time);
    const matchId = String(row.match_id);
    const winner = row.winning_team === 'Team0' ? 0 : 1;
    const topObjectiveDamage = getTopObjectiveDamage(row.players.map(player => player.final_stats?.boss_damage));
    const matchLeaders = getMatchStatLeaders(row.players.map(metadataPlayerStats));
    const hasFullLeaders = leaderStats.every(key => matchLeaders[key] !== undefined);
    const players = row.players
      .filter(player => byAccount.has(player.account_id) && ['Team0', 'Team1'].includes(player.team))
      .map(player => ({...player, team: player.team === 'Team0' ? 0 : 1, stats: player.final_stats ? [player.final_stats] : []}));
    if (!players.length) continue;
    const banned = rankedBans(row);
    if (banned) bans[matchId] = banned;
    const normalized = normalizeMatch({
      match_info: {...row, start_time: time, winning_team: winner, match_outcome: 0, players},
    }, catalog);
    const playedAt = new Date(time * 1000).toISOString();

    for (const player of normalized.players) {
      const id = `${matchId}-${player.accountId}`;
      const abilityById = new Map(player.abilities.map(ability => [ability.id, ability]));
      const skills = player.abilityEvents.map(({id, index, tier, time: upgradeTime}) => ({
        ...abilityById.get(id), index, tier, time: upgradeTime,
      }));
      matches.set(id, {
        id, matchId, accountId: player.accountId, patch: patch?.id ?? 'unknown', playedAt,
        player: byAccount.get(player.accountId).name,
        hero: {id: player.heroId, name: player.hero, image: player.image},
        won: player.team === winner,
        ...(player.mvp === undefined ? {} : {mvp: player.mvp}),
        kda: [player.kills, player.deaths, player.assists],
        netWorth: player.netWorth,
        heroDamage: player.damage,
        objectiveDamage: player.objectiveDamage,
        healing: player.healing,
        topObjectiveDamage,
        ...(hasFullLeaders ? {leadingStats: leadingStatsFor(player, matchLeaders)} : {}),
        build: {
          duration: normalized.duration,
          items: player.purchases.filter(item => item.type === 'upgrade')
            .map(({id: itemId, index, name: itemName, time: purchaseTime, slot, image: itemImage, soldTime, flags, imbue}) => (
              // imbue: the hero ability the item is imbued to (only stored when set).
              {id: itemId, index, name: itemName, time: purchaseTime, slot, image: itemImage, soldTime, flags, ...(imbue ? {imbue} : {})}
            )),
          abilities: player.abilities,
          skills,
        },
      });
      if (!patch) hasUnknownPatch = true;
    }
  }

  return {
    start: new Date(start * 1000).toISOString(),
    end: new Date(end * 1000).toISOString(),
    roster,
    patches: [
      ...publishedPatches.map(({id, name, link}) => ({id, name, ...postFields(link)})),
      ...(hasUnknownPatch ? [{id: 'unknown', name: 'Patch unknown'}] : []),
    ],
    matches: [...matches.values()].sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId)),
    bans,
  };
}

/** The heroes banned in a Deadlock API match row, or undefined when the API has none for it.
    The API leaves `banned_hero_ids` empty when it could not read the bans, so empty means unknown, not "no bans". */
export function rankedBans(row) {
  const ids = Array.isArray(row.banned_hero_ids)
    ? row.banned_hero_ids.filter(id => Number.isSafeInteger(id) && id > 0) : [];
  return ids.length ? ids : undefined;
}

/** Keeps the bans of matches still in the snapshot; later sources win, and an unknown read never erases a known one. */
export function mergeRankedBans(sources, matches) {
  const kept = new Set(matches.map(match => match.matchId));
  return Object.fromEntries(sources.flatMap(source => Object.entries(source ?? {}))
    .filter(([matchId]) => kept.has(matchId))
    .sort(([a], [b]) => Number(b) - Number(a)));
}

export function mergeRankedSnapshots(previous, updates, {roster, patchNotes, start, end}) {
  const names = new Map(roster.map(player => [player.id, player.name]));
  const allPatches = [...previous.patches, ...updates.flatMap(snapshot => snapshot.patches), ...rankedPatches(patchNotes)];
  const known = new Set([...allPatches.map(patch => patch.id), ...patchNotes.map(patch => patch.pub_date)]);
  // Later entries (the fresh patch notes) win, keeping an earlier link or thumbnail if a later entry has none.
  const patchById = new Map();
  for (const {id, name, link, ...images} of allPatches) {
    if (foldedPatch(id) || visualUpdate(id)) continue;
    patchById.set(id, {id, name: combinedName(id, known) ?? name, time: unixTime(id), ...postFields(link ?? patchById.get(id)?.link, keptImages(images, patchById.get(id)))});
  }
  // Archived scrims still need their patch boundaries after ranked matches expire.
  const publishedPatches = [...patchById.values()].filter(patch => patch.time <= end)
    .sort((a, b) => b.time - a.time);
  const matches = new Map();
  for (const snapshot of [previous, ...updates]) {
    for (const match of snapshot.matches) {
      const time = Date.parse(match.playedAt) / 1000;
      if (time < start || time > end || !names.has(match.accountId)) continue;
      const existing = matches.get(match.id);
      const mvp = match.mvp ?? existing?.mvp;
      const objectiveDamage = match.objectiveDamage ?? existing?.objectiveDamage ?? null;
      const topObjectiveDamage = match.topObjectiveDamage ?? existing?.topObjectiveDamage ?? null;
      const healing = match.healing ?? existing?.healing;
      const leadingStats = match.leadingStats ?? existing?.leadingStats;
      const patch = publishedPatches.find(patch => patch.time <= time)?.id ?? match.patch;
      matches.set(match.id, {
        ...match, ...(mvp === undefined ? {} : {mvp}), ...(leadingStats === undefined ? {} : {leadingStats}),
        ...(healing == null ? {} : {healing}),
        patch, objectiveDamage, topObjectiveDamage, player: names.get(match.accountId),
      });
    }
  }
  const orderedMatches = [...matches.values()]
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId) || a.accountId - b.accountId);
  const patches = publishedPatches.map(({id, name, link, ...images}) => ({id, name, ...postFields(link, images)}));
  if (orderedMatches.some(match => match.patch === 'unknown')) patches.push({id: 'unknown', name: 'Patch unknown'});
  const bans = mergeRankedBans([previous, ...updates].map(snapshot => snapshot.bans), orderedMatches);
  return {start: new Date(start * 1000).toISOString(), end: new Date(end * 1000).toISOString(), roster, patches, matches: orderedMatches, bans};
}
