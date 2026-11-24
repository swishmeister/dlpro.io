const initialRating = 1500;
const tournamentK = 32;
const scrimK = 16;
const weekSeconds = 7 * 24 * 60 * 60;
const regions = ['NA', 'EU'];

/** @typedef {{name: string, rating: number, wins: number, losses: number}} TeamRating */
/** @typedef {{region: string, edition: number, name: string, url: string, date?: string}} Champion */
/** @typedef {{time: number, winner: string, loser: string, change: number}} RatingChange */
/** @typedef {{id: string, startTime: number, duration: number, winner: number | null, event: {name: string, region: string, edition?: number, date?: string, stage: string, teams: string[], winnerName: string, sourceUrl: string, series?: {id: string, bestOf: number}}}} NightShiftGame */
/** @typedef {{id: string, startTime: number, duration: number, winner: number, sides: {name: string | null, registeredPlayers: number}[]}} Scrim */

/** @param {Map<string, TeamRating>} board @param {string} name */
function teamOn(board, name) {
  const team = board.get(name) ?? {name, rating: initialRating, wins: 0, losses: 0};
  board.set(name, team);
  return team;
}

/** @param {TeamRating} winner @param {TeamRating} loser @param {number} k */
function applyResult(winner, loser, k) {
  const expected = 1 / (1 + 10 ** ((loser.rating - winner.rating) / 400));
  const change = k * (1 - expected);
  winner.rating += change;
  loser.rating -= change;
  winner.wins++;
  loser.losses++;
  return change;
}

/**
 * @param {NightShiftGame[]} games
 * @param {Champion[]} earlierChampions
 * @param {(name: string) => string} [canonicalName]
 */
export function rateNightShift(games, earlierChampions, canonicalName = name => name) {
  /** @type {Map<string, NightShiftGame[]>} */
  const groups = new Map();
  for (const game of new Map(games.map(game => [game.id, game])).values()) {
    const {event, winner} = game;
    if (!regions.includes(event.region) || !event.edition || !event.series ||
        !event.teams.includes(event.winnerName) || (winner !== 0 && winner !== 1)) continue;
    const key = `${event.region}:${event.edition}:${event.series.id}`;
    const group = groups.get(key) ?? [];
    group.push(game);
    groups.set(key, group);
  }

  const series = [...groups.values()].flatMap(group => {
    const ordered = [...group].sort((a, b) => a.startTime - b.startTime);
    const {event} = ordered[0];
    const teams = event.teams.map(canonicalName);
    if (teams.length !== 2 || teams[0] === teams[1] || !event.series) return [];
    const target = Math.floor(event.series.bestOf / 2) + 1;
    const wins = [0, 0];
    for (const game of ordered) {
      const side = teams.indexOf(canonicalName(game.event.winnerName));
      if (side === -1) continue;
      wins[side]++;
      if (wins[side] === target) {
        return [{event, winner: teams[side], loser: teams[1 - side], time: game.startTime + game.duration}];
      }
    }
    return [];
  }).sort((a, b) => a.time - b.time);

  /** @type {RatingChange[]} */
  const changes = [];
  /** @type {Champion[]} */
  const titles = [];
  const standings = regions.map(region => {
    /** @type {Map<string, TeamRating>} */
    const board = new Map();
    /** @type {Map<number, Champion>} */
    const champions = new Map(earlierChampions.filter(entry => entry.region === region)
      .map(entry => [entry.edition, {...entry, name: canonicalName(entry.name)}]));
    const played = series.filter(result => result.event.region === region);
    for (const {event, winner, loser, time} of played) {
      changes.push({time, winner, loser, change: applyResult(teamOn(board, winner), teamOn(board, loser), tournamentK)});
      if (event.stage === 'Finals' && event.edition) {
        champions.set(event.edition, {region, edition: event.edition, name: winner, url: event.sourceUrl, date: event.date});
      }
    }
    titles.push(...champions.values());
    const latest = Math.max(...champions.keys());
    const current = champions.get(latest);
    let streak = 0;
    if (current) {
      for (let edition = latest; champions.get(edition)?.name === current.name; edition--) streak++;
    }
    return {
      region,
      champion: current ? {...current, streak} : null,
      teams: [...board.values()].sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name)),
      firstEdition: played.length ? Math.min(...played.map(result => result.event.edition ?? Infinity)) : null,
    };
  });
  return {standings, changes, titles};
}

/**
 * @param {Scrim[]} matches
 * @param {RatingChange[]} officialChanges
 * @param {number} now
 * @param {(name: string) => string} [canonicalName]
 */
export function rateScrimForm(matches, officialChanges, now, canonicalName = name => name) {
  /** @type {Map<string, TeamRating>} */
  const board = new Map();
  /** @type {Map<string, {change: number, wins: number, losses: number}>} */
  const form = new Map();
  const cutoff = now - weekSeconds;
  const scrims = [...new Map(matches.map(match => [match.id, match])).values()].flatMap(match => {
    const {winner, sides} = match;
    if (sides.length !== 2 || (winner !== 0 && winner !== 1) ||
        sides.some(side => !side.name || side.registeredPlayers < 4)) return [];
    const names = sides.map(side => canonicalName(side.name ?? ''));
    if (names[0] === names[1]) return [];
    return [{time: match.startTime + match.duration, winner: names[winner], loser: names[1 - winner]}];
  });
  const timeline = [...officialChanges, ...scrims].filter(result => result.time <= now)
    .sort((a, b) => a.time - b.time || Number('change' in b) - Number('change' in a));
  let rated = 0;
  for (const result of timeline) {
    const winner = teamOn(board, result.winner);
    const loser = teamOn(board, result.loser);
    if ('change' in result) {
      winner.rating += result.change;
      loser.rating -= result.change;
      continue;
    }
    const change = applyResult(winner, loser, scrimK);
    if (result.time < cutoff) continue;
    rated++;
    const win = form.get(winner.name) ?? {change: 0, wins: 0, losses: 0};
    const loss = form.get(loser.name) ?? {change: 0, wins: 0, losses: 0};
    form.set(winner.name, {...win, change: win.change + change, wins: win.wins + 1});
    form.set(loser.name, {...loss, change: loss.change - change, losses: loss.losses + 1});
  }
  return {
    rated,
    teams: [...form.entries()].map(([name, {change, wins, losses}]) =>
      ({name, rating: teamOn(board, name).rating, change, wins, losses}))
      .sort((a, b) => b.change - a.change || b.rating - a.rating || a.name.localeCompare(b.name)),
  };
}
