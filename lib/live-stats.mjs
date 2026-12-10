/* Live match stats from the Deadlock API's broadcast queries (/v1/matches/demo/live/query): the SQL the
   live page streams, and the pure helpers that turn the streamed rows into a scoreboard. Plain JS so the
   stream watcher script and the tests can use it too. */

export const deadlockApi = 'https://api.deadlock-api.com';
export const ticksPerSecond = 64;
/** Steam's 64-bit IDs are the 32-bit account IDs the API and team rosters use, plus this. */
const steamIdBase = 76561197960265728n;

const playerColumns = {
  name: 'm_iszPlayerName', team: 'm_iTeamNum', steamId: 'm_steamID', hero: 'm_PlayerDataGlobal__m_nHeroID',
  level: 'm_PlayerDataGlobal__m_iLevel', kills: 'm_PlayerDataGlobal__m_iPlayerKills', deaths: 'm_PlayerDataGlobal__m_iDeaths',
  assists: 'm_PlayerDataGlobal__m_iPlayerAssists', souls: 'm_PlayerDataGlobal__m_iGoldNetWorth', lastHits: 'm_PlayerDataGlobal__m_iLastHits',
  denies: 'm_PlayerDataGlobal__m_iDenies', damage: 'm_PlayerDataGlobal__m_iHeroDamage', objective: 'm_PlayerDataGlobal__m_iObjectiveDamage',
  healing: 'm_PlayerDataGlobal__m_iHeroHealing',
  // The items the player holds now, in the order they were bought (decode with itemIds).
  upgrades: 'm_PlayerDataGlobal__m_vecUpgrades',
};
const rulesColumns = {
  start: 'm_pGameRules__m_flGameStartTime', pausedTicks: 'm_pGameRules__m_nTotalPausedTicks',
  paused: 'm_pGameRules__m_bGamePaused', winner: 'm_pGameRules__m_iWinningTeam',
};
const select = columns => Object.entries(columns).map(([as, column]) => `"${column}" AS "${as}"`).join(', ');

/** One row per player each time their stats change. Spectators and casters have no hero. */
export const playerQuery = `SELECT tick, ${select(playerColumns)} FROM CCitadelPlayerController WHERE "${playerColumns.hero}" > 0`;
/** The game clock: when the game started, time spent paused, and the winner once there is one. */
export const rulesQuery = `SELECT tick, ${select(rulesColumns)} FROM CCitadelGameRulesProxy`;

/**
 * Item IDs from the upgrades column. The broadcast gives each as 8 bytes in hex, little-endian
 * ("e0ab3ee600000000" is 3862866912, Restorative Shot); plain numbers pass through.
 * @param {unknown} value
 * @returns {number[]}
 */
export function itemIds(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap(entry => {
    if (typeof entry === 'number') return entry > 0 ? [entry] : [];
    if (typeof entry !== 'string' || !/^[0-9a-f]{8,16}$/i.test(entry)) return [];
    const bytes = entry.slice(0, 8).match(/../g).reverse().join('');
    const id = Number.parseInt(bytes, 16);
    return id > 0 ? [id] : [];
  });
}

export const liveQueryUrl = (query, broadcastUrl) =>
  `${deadlockApi}/v1/matches/demo/live/query?${new URLSearchParams({query, broadcast_url: broadcastUrl})}`;

/** The in-game teams: 2 is Amber, 3 is Sapphire. */
export const gameTeams = [2, 3];
export const teamColor = team => team === 2 ? 'Amber' : 'Sapphire';

export function accountId(steamId) {
  if (steamId === null || steamId === undefined) return null;
  const id = BigInt(steamId) - steamIdBase;
  return id > 0n ? Number(id) : Number(steamId) || null;
}

/** Seconds of game time at a tick, from the game rules row (null before the game has started). */
export function gameClock(tick, rules) {
  if (!rules || !rules.start) return null;
  const seconds = (tick - (rules.pausedTicks ?? 0)) / ticksPerSecond - rules.start;
  return seconds >= 0 ? seconds : null;
}

export const formatClock = seconds => seconds === null ? '–' : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const nameKey = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Which series team plays each in-game team. Rosters give account IDs; failing that, players' names
 * usually start with their team tag ("NTMR Sniper"). Returns {2: index, 3: index} into seriesTeams,
 * with null for a side that can't be told.
 * @param {{team: number, steamId?: string|number|null, name: string}[]} players
 * @param {{name: string, accounts: number[], tags: string[]}[]} seriesTeams
 */
export function assignSides(players, seriesTeams) {
  const score = (team, index) => {
    const side = players.filter(player => player.team === team);
    const accounts = new Set(seriesTeams[index].accounts);
    const tags = seriesTeams[index].tags.map(nameKey).filter(Boolean);
    return side.reduce((sum, player) => {
      if (accounts.has(accountId(player.steamId))) return sum + 2;
      return tags.some(tag => nameKey(player.name).startsWith(tag)) ? sum + 1 : sum;
    }, 0);
  };
  if (seriesTeams.length !== 2) return {2: null, 3: null};
  const straight = score(2, 0) + score(3, 1), swapped = score(2, 1) + score(3, 0);
  if (straight === swapped) return {2: null, 3: null};
  return straight > swapped ? {2: 0, 3: 1} : {2: 1, 3: 0};
}

/** Team totals for the scoreboard. */
export function teamTotals(players, team) {
  const side = players.filter(player => player.team === team);
  const sum = key => side.reduce((total, player) => total + (Number(player[key]) || 0), 0);
  return {kills: sum('kills'), deaths: sum('deaths'), souls: sum('souls'), damage: sum('damage'), objective: sum('objective'), players: side.length};
}

/**
 * Parses a Server-Sent Events text stream incrementally. Returns a function to feed it chunks of text;
 * it calls onEvent(name, data) for each complete event ('message' when the stream names none).
 */
export function sseParser(onEvent) {
  let buffer = '', event = 'message', data = [];
  return chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/, '');
      buffer = buffer.slice(end + 1);
      if (line === '') {
        if (data.length) onEvent(event, data.join('\n'));
        event = 'message';
        data = [];
      } else if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
  };
}
