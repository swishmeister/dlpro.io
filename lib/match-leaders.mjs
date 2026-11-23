export const leaderStats = /** @type {const} */ (['netWorth', 'kills', 'assists', 'damage', 'objectiveDamage', 'healing']);

/** @typedef {typeof leaderStats[number]} LeaderStat */
/** @typedef {Partial<Record<LeaderStat, number | null>>} PlayerStats */

/** @param {PlayerStats[]} players */
export function getMatchStatLeaders(players) {
  /** @type {Partial<Record<LeaderStat, number>>} */
  const leaders = {};
  if (players.length !== 12) return leaders;
  for (const key of leaderStats) {
    const values = players.map(player => player[key]);
    if (!values.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0)) continue;
    leaders[key] = Math.max(...values);
  }
  return leaders;
}

/** @param {PlayerStats} player @param {Partial<Record<LeaderStat, number>>} leaders */
export function leadingStatsFor(player, leaders) {
  return leaderStats.filter(key => (leaders[key] ?? 0) > 0 && player[key] === leaders[key]);
}

/** @param {{net_worth?: number, kills?: number, assists?: number, final_stats?: {net_worth?: number, kills?: number, assists?: number, player_damage?: number, boss_damage?: number, player_healing?: number}}} player */
export function metadataPlayerStats(player) {
  const stats = player.final_stats;
  return {
    netWorth: player.net_worth ?? stats?.net_worth,
    kills: player.kills ?? stats?.kills,
    assists: player.assists ?? stats?.assists,
    damage: stats?.player_damage,
    objectiveDamage: stats?.boss_damage,
    healing: stats?.player_healing,
  };
}
