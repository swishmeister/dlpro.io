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

export function rankedPatches(patchNotes) {
  return patchNotes
    .filter(patch => /\b(?:update|patch|hotfix)\b/i.test(patch.title))
    .map(patch => ({id: patch.pub_date, name: patch.title.trim(), time: unixTime(patch.pub_date)}))
    .filter(patch => Number.isFinite(patch.time))
    .sort((a, b) => b.time - a.time);
}

export function makeRankedSnapshot({rows, roster, catalog, patchNotes, end, start = end - windowSeconds}) {
  const byAccount = new Map(roster.map(player => [player.id, player]));
  const publishedPatches = rankedPatches(patchNotes);
  const usedPatches = new Set();
  const matches = new Map();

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
        topObjectiveDamage,
        ...(hasFullLeaders ? {leadingStats: leadingStatsFor(player, matchLeaders)} : {}),
        build: {
          duration: normalized.duration,
          items: player.purchases.filter(item => item.type === 'upgrade')
            .map(({id: itemId, index, name: itemName, time: purchaseTime, slot, image: itemImage, soldTime, flags}) => (
              {id: itemId, index, name: itemName, time: purchaseTime, slot, image: itemImage, soldTime, flags}
            )),
          abilities: player.abilities,
          skills,
        },
      });
      usedPatches.add(patch?.id ?? 'unknown');
    }
  }

  return {
    start: new Date(start * 1000).toISOString(),
    end: new Date(end * 1000).toISOString(),
    roster,
    patches: [
      ...publishedPatches.filter(patch => usedPatches.delete(patch.id)).map(({id, name}) => ({id, name})),
      ...(usedPatches.has('unknown') ? [{id: 'unknown', name: 'Patch unknown'}] : []),
    ],
    matches: [...matches.values()].sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId)),
  };
}

export function mergeRankedSnapshots(previous, updates, {roster, patchNotes, start, end}) {
  const names = new Map(roster.map(player => [player.id, player.name]));
  const matches = new Map();
  for (const snapshot of [previous, ...updates]) {
    for (const match of snapshot.matches) {
      const time = Date.parse(match.playedAt) / 1000;
      if (time < start || time > end || !names.has(match.accountId)) continue;
      const existing = matches.get(match.id);
      const mvp = match.mvp ?? existing?.mvp;
      const objectiveDamage = match.objectiveDamage ?? existing?.objectiveDamage ?? null;
      const topObjectiveDamage = match.topObjectiveDamage ?? existing?.topObjectiveDamage ?? null;
      const leadingStats = match.leadingStats ?? existing?.leadingStats;
      matches.set(match.id, {
        ...match, ...(mvp === undefined ? {} : {mvp}), ...(leadingStats === undefined ? {} : {leadingStats}),
        objectiveDamage, topObjectiveDamage, player: names.get(match.accountId),
      });
    }
  }
  const orderedMatches = [...matches.values()]
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId) || a.accountId - b.accountId);
  const patchById = new Map([
    ...previous.patches,
    ...updates.flatMap(snapshot => snapshot.patches),
    ...rankedPatches(patchNotes),
  ].map(patch => [patch.id, patch.name]));
  const patchIds = new Set(orderedMatches.map(match => match.patch));
  const patches = [...patchIds].sort((a, b) => Number(a === 'unknown') - Number(b === 'unknown') || b.localeCompare(a))
    .map(id => ({id, name: patchById.get(id) ?? 'Patch unknown'}));
  return {start: new Date(start * 1000).toISOString(), end: new Date(end * 1000).toISOString(), roster, patches, matches: orderedMatches};
}
