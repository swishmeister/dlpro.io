const hour = 3600;

export function officialMatchIds(brackets) {
  return brackets.flatMap(series => [
    ...(series.reservedIds ?? []),
    ...series.games.flatMap(game => [game.listedId, game.matchId].filter(Boolean)),
  ]);
}

export function bracketResult(series) {
  const wins = [0, 0];
  const target = Math.floor(series.bestOf / 2) + 1;
  for (const game of series.games) wins[game.winner - 1]++;
  return {wins, finished: Math.max(...wins) >= target || series.games.length >= series.bestOf};
}

export function inTournamentWindow(match, series) {
  if (Number.isFinite(series.scheduledAt)) {
    return match.startTime >= series.scheduledAt - hour && match.startTime <= series.scheduledAt + 6 * hour;
  }
  const day = Date.parse(series.scheduled) / 1000;
  return match.startTime >= day - 12 * hour && match.startTime < day + 36 * hour;
}

const sameName = (a, b) => a?.trim().toLowerCase() === b?.trim().toLowerCase();

function bracketSide(match, team, expected) {
  const observed = match.sides.findIndex(side => sameName(side.name, team));
  return observed === -1 && expected != null && !match.sides[expected]?.name ? expected : observed;
}

export function exactBracketMap(match, series, game) {
  if (!inTournamentWindow(match, series) || !Number.isFinite(game.duration) ||
      Math.abs(match.duration - game.duration) > 2 || game.picks?.length !== 2 ||
      game.picks.some(picks => picks?.length !== 6)) return false;
  const sides = series.teams.map((team, index) => bracketSide(match, team, game.sides?.[index]));
  if (sides[0] === sides[1] || sides[game.winner - 1] !== match.winner) return false;
  return series.teams.every((team, index) => {
    const side = match.sides[sides[index]];
    const heroes = side?.heroes.map(hero => hero.id);
    return heroes?.length === 6 && new Set(heroes).size === 6 &&
      game.picks[index].every(id => heroes.includes(id)) &&
      (game.sides?.[index] == null || game.sides[index] === sides[index]);
  });
}

export function reconcileScrims(matches, brackets, archivedIds) {
  const official = new Set([...archivedIds, ...officialMatchIds(brackets)].map(String));
  const unresolved = brackets.filter(series =>
    !bracketResult(series).finished || series.games.some(game => !game.verified));
  const scrims = [];
  const review = [];
  for (const match of matches) {
    if (official.has(match.id)) continue;
    const possible = unresolved.some(series => inTournamentWindow(match, series) &&
      (series.teams.every(team => bracketSide(match, team) !== -1) ||
       series.games.some(game => !game.verified && exactBracketMap(match, series, game))));
    (possible ? review : scrims).push(match);
  }
  return {scrims, review};
}
