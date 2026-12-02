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
/* The combined name, used only when the follow-up patch is among the known patch ids. */
const combinedName = (id, knownIds) => Object.entries(combinedPatches)
  .find(([folded, entry]) => entry.into === id && knownIds.has(folded))?.[1].name;

export function rankedPatches(patchNotes) {
  const known = new Set(patchNotes.map(patch => patch.pub_date));
  return patchNotes
    .filter(patch => /\b(?:update|patch|hotfix)\b/i.test(patch.title) && !foldedPatch(patch.pub_date))
    .map(patch => ({id: patch.pub_date, name: combinedName(patch.pub_date, known) ?? patch.title.trim(), time: unixTime(patch.pub_date)}))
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
      ...publishedPatches.map(({id, name}) => ({id, name})),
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
  const patchById = new Map(allPatches.filter(({id}) => !foldedPatch(id))
    .map(({id, name}) => [id, {id, name: combinedName(id, known) ?? name, time: unixTime(id)}]));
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
  const patches = publishedPatches.map(({id, name}) => ({id, name}));
  if (orderedMatches.some(match => match.patch === 'unknown')) patches.push({id: 'unknown', name: 'Patch unknown'});
  const bans = mergeRankedBans([previous, ...updates].map(snapshot => snapshot.bans), orderedMatches);
  return {start: new Date(start * 1000).toISOString(), end: new Date(end * 1000).toISOString(), roster, patches, matches: orderedMatches, bans};
}
