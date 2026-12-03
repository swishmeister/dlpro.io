const sideNumbers = {Team0: 0, Team1: 1};
export const minimumScrimPlayers = 3;
export const scrimPageSize = 100;
export const scrimLookbackSeconds = 7 * 24 * 60 * 60;

export function registeredScrimTeams(games, currentTeamName = name => name) {
  const seen = new Set();
  const teams = new Map();
  const latestFirst = [...games].sort((first, second) => second.startTime - first.startTime);
  for (const game of latestFirst) {
    for (const player of game.players) {
      const listed = game.event.teamNames?.[player.team];
      const name = listed && currentTeamName(listed);
      if (!name || !Number.isSafeInteger(player.accountId) || player.accountId <= 0 || seen.has(player.accountId)) continue;
      seen.add(player.accountId);
      const roster = teams.get(name) ?? [];
      roster.push({accountId: player.accountId, name: player.name});
      teams.set(name, roster);
    }
  }
  return [...teams.entries()].map(([name, players]) => ({
    name,
    players: players.sort((first, second) => first.name.localeCompare(second.name)),
  })).sort((first, second) => first.name.localeCompare(second.name));
}

/** Teams whose official games count toward rosters: any non-APAC tournament in the last 60 days. */
export const rosterWindowSeconds = 60 * 24 * 60 * 60;

/**
 * Adds the directory's hand-listed players to the rosters seen in official games. A listed player joins the
 * listed team (leaving any team they played for before); everyone else keeps their most recent team.
 * @param {{name: string, players: {accountId: number, name: string}[]}[]} registered from registeredScrimTeams
 * @param {{name: string, roster?: {name: string, accountId?: number}[]}[]} directory
 */
export function mergeDirectoryRosters(registered, directory) {
  const accounts = new Map(registered.flatMap(team => team.players.map(player => [player.accountId, {team: team.name, player}])));
  for (const team of directory) {
    for (const {accountId, name} of team.roster ?? []) {
      if (Number.isSafeInteger(accountId) && accountId > 0) accounts.set(accountId, {team: team.name, player: {accountId, name}});
    }
  }
  const teams = new Map();
  for (const {team, player} of accounts.values()) teams.set(team, [...(teams.get(team) ?? []), player]);
  return [...teams].map(([name, players]) => ({
    name, players: players.sort((first, second) => first.name.localeCompare(second.name)),
  })).sort((first, second) => first.name.localeCompare(second.name));
}

/** Which side (0 or 1) fields at least three rostered players of each team, or null when that isn't clear. */
export function rosterSides(players, teams, accountTeams) {
  const sides = teams.map(name => {
    const counts = [0, 1].map(side => players.filter(player => player.team === side && accountTeams.get(player.account_id) === name).length);
    const side = counts.findIndex(count => count >= minimumScrimPlayers);
    return side !== -1 && counts[1 - side] < minimumScrimPlayers ? side : null;
  });
  return sides.every(side => side !== null) && sides[0] !== sides[1] ? sides : null;
}

export function scrimQuery(accounts, start, end, beforeId) {
  const query = new URLSearchParams({
    account_ids: accounts.join(','),
    match_mode: 'private_lobby',
    min_unix_timestamp: String(start),
    max_unix_timestamp: String(end),
    include_info: 'true',
    include_player_info: 'true',
    only_filtered_players: 'false',
    order_by: 'match_id',
    order_direction: 'desc',
    limit: String(scrimPageSize),
  });
  if (beforeId !== undefined) query.set('max_match_id', String(beforeId));
  return query;
}

export function collectScrims({rows, teams, archivedIds, catalog, previous = []}) {
  const knownTeams = new Map(teams.flatMap(team => team.players.map(player => [player.accountId, team.name])));
  const archived = new Set(archivedIds.map(String));
  const scrims = new Map(previous.filter(match => !archived.has(match.id)).map(match => [match.id, match]));

  for (const match of rows) {
    const id = String(match.match_id);
    const winner = sideNumbers[match.winning_team];
    const {start_time: timestamp} = match;
    const startTime = typeof timestamp === 'number' ? timestamp : Date.parse(
      /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(timestamp)
        ? timestamp.replace(' ', 'T') + 'Z' : timestamp,
    ) / 1000;
    if (archived.has(id) || match.match_mode !== 'PrivateLobby' || match.match_outcome !== 'TeamWin' ||
        winner === undefined || !Number.isFinite(startTime) || !Number.isFinite(match.duration_s) ||
        !Array.isArray(match.players)) continue;

    const sides = ['Team0', 'Team1'].map(side => {
      const players = [...new Map(match.players.filter(player => player.team === side)
        .map(player => [player.account_id, player])).values()];
      const counts = new Map();
      for (const player of players) {
        const team = knownTeams.get(player.account_id);
        if (team) counts.set(team, (counts.get(team) ?? 0) + 1);
      }
      // At three of six, a mixed side can reach the bar for two teams: name it only for a clear majority.
      const ranked = [...counts.entries()].sort(([, a], [, b]) => b - a);
      const [name, registeredPlayers] = ranked[0]?.[1] >= minimumScrimPlayers && ranked[0][1] > (ranked[1]?.[1] ?? 0)
        ? ranked[0] : [null, 0];
      return {
        name, registeredPlayers,
        heroes: players.map(player => {
          const hero = catalog.heroes[player.hero_id];
          return {id: player.hero_id, name: hero?.name ?? `Hero ${player.hero_id}`, image: hero?.image ?? ''};
        }),
      };
    });

    // Keep previously accepted matches when a roster changes later.
    if (!sides.some(side => side.name)) continue;
    scrims.set(id, {id, startTime, duration: match.duration_s, winner, sides});
  }
  return [...scrims.values()].sort((first, second) => second.startTime - first.startTime);
}
