export const startingElo = 1000;
export const minimumProSeries = 5;
export const proTierWeights = {
  A: {k: 40, attendance: 20},
  B: {k: 20, attendance: 15},
};
export const inactiveWeekDecay = 10;
export const inactiveWeekDecayMultiplier = 1.5;
const scrimK = 16;
const weekSeconds = 7 * 24 * 60 * 60;
const regions = ['NA', 'EU'];

/** @typedef {{name: string, rating: number, wins: number, losses: number}} TeamRating */
/** @typedef {{region: string, edition: number, name: string, url: string, date?: string}} Champion */
/** @typedef {{time: number, winner: string, loser: string, change: number} | {time: number, team: string, change: number}} RatingChange */
/** @typedef {{tier?: string, tournament?: string}} TournamentTier */
/** @typedef {{id: string, startTime: number, duration: number, winner: number | null, event: TournamentTier & {name?: string, region: string, edition?: number, date?: string, stage: string, teams: string[], winnerName: string, sourceUrl: string, series?: {id: string, bestOf: number}, game?: number}}} OfficialGame */
/** @typedef {TournamentTier & {id: string, name?: string, region?: string, stage?: string, edition?: number, scheduled: string, scheduledAt?: number, date?: string, sourceUrl?: string, teams: string[], bestOf: number, games: {game: number, winner: number, duration?: number}[]}} Bracket */
/** @typedef {{id: string, startTime: number, duration: number, winner: number, sides: {name: string | null, registeredPlayers: number}[]}} Scrim */
/** @typedef {{number: number, winner: string, time: number}} PlayedMap */
/** @typedef {TournamentTier & {name: string, region: string, stage: string, edition?: number, date?: string, sourceUrl: string, teams: string[], bestOf: number, maps: PlayedMap[]}} ResultSeries */

/** @param {string | undefined} tier */
function tierWeight(tier) {
  return tier === 'A' || tier === 'B' ? proTierWeights[tier] : undefined;
}

/** @param {Map<string, TeamRating>} board @param {string} name */
function teamOn(board, name) {
  const team = board.get(name) ?? {name, rating: startingElo, wins: 0, losses: 0};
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
 * @param {OfficialGame[]} games
 * @param {Bracket[]} brackets
 * @param {(name: string) => string} canonicalName
 * @param {(name: string) => string | undefined} teamRegion
 */
function officialSeries(games, brackets, canonicalName, teamRegion) {
  /** @type {Map<string, ResultSeries>} */
  const series = new Map();
  for (const game of new Map(games.map(game => [game.id, game])).values()) {
    const {event, winner} = game;
    if (!event.series || (winner !== 0 && winner !== 1)) continue;
    const key = `${event.region}:${event.edition ?? event.name}:${event.series.id}`;
    const result = series.get(key) ?? {
      name: event.name ?? `Night Shift #${event.edition}`, region: event.region, stage: event.stage,
      edition: event.edition, date: event.date, sourceUrl: event.sourceUrl,
      tournament: event.tournament, tier: event.tier,
      teams: event.teams.map(canonicalName), bestOf: event.series.bestOf, maps: [],
    };
    const winnerName = canonicalName(event.winnerName);
    if (!result.teams.includes(winnerName)) continue;
    result.maps.push({number: event.game ?? result.maps.length + 1, winner: winnerName, time: game.startTime + game.duration});
    series.set(key, result);
  }
  for (const bracket of brackets) {
    if (!bracket.name || !bracket.region || !bracket.stage || !bracket.games.length) continue;
    const key = `${bracket.region}:${bracket.edition ?? bracket.name}:${bracket.id}`;
    const archive = series.get(key);
    const teams = bracket.teams.map(canonicalName);
    if (archive && !teams.every(name => archive.teams.includes(name))) continue;
    let estimate = bracket.scheduledAt ?? Date.parse(`${bracket.scheduled}T23:59:59Z`) / 1000;
    const maps = new Map(archive?.maps.map(map => [map.number, map]));
    for (const map of [...bracket.games].sort((a, b) => a.game - b.game)) {
      const archivedMap = maps.get(map.game);
      estimate = archivedMap?.time ?? estimate + (map.duration ?? 0);
      if (!archivedMap) maps.set(map.game, {number: map.game, winner: teams[map.winner - 1], time: estimate});
    }
    series.set(key, {
      name: bracket.name, region: bracket.region, stage: bracket.stage, edition: bracket.edition,
      date: bracket.date, sourceUrl: bracket.sourceUrl ?? archive?.sourceUrl ?? '',
      tournament: bracket.tournament ?? archive?.tournament, tier: bracket.tier ?? archive?.tier,
      teams, bestOf: bracket.bestOf, maps: [...maps.values()],
    });
  }

  return [...series.values()].flatMap(result => {
    const [first, second] = result.teams;
    if (!first || !second || first === second) return [];
    const firstRegion = teamRegion(first);
    const secondRegion = teamRegion(second);
    const region = !result.edition && firstRegion && firstRegion === secondRegion ? firstRegion : result.region;
    const crossRegion = !result.edition && [firstRegion, secondRegion].some(known => known && known !== region);
    return [{...result, ratingRegion: regions.includes(region) && !crossRegion ? region : undefined}];
  });
}

/** @param {ResultSeries} series @param {number} now */
function seriesResult(series, now) {
  const wins = new Map();
  const target = Math.floor(series.bestOf / 2) + 1;
  for (const map of [...series.maps].sort((a, b) => a.number - b.number)) {
    if (map.time > now || !series.teams.includes(map.winner)) continue;
    const count = (wins.get(map.winner) ?? 0) + 1;
    wins.set(map.winner, count);
    if (count === target) {
      return {winner: map.winner, loser: series.teams.find(team => team !== map.winner) ?? '', time: map.time};
    }
  }
  return null;
}

/**
 * @param {OfficialGame[]} games
 * @param {Champion[]} earlierChampions
 * @param {(name: string) => string} [canonicalName]
 * @param {{brackets?: Bracket[], teamRegion?: (name: string) => string | undefined, now?: number}} [options]
 */
export function rateNightShift(games, earlierChampions, canonicalName = name => name, options = {}) {
  const {brackets = [], teamRegion = () => undefined, now = Infinity} = options;
  const series = officialSeries(games, brackets, canonicalName, teamRegion);
  const decided = series.flatMap(event => {
    const result = seriesResult(event, now);
    return result ? [{...result, event}] : [];
  }).sort((a, b) => a.time - b.time);
  // A recorded map establishes attendance, even in an unrated event or a series without a winner.
  const attendance = series.flatMap(event => {
    const tournament = event.tournament ?? `${event.region}:${event.name}`;
    return event.maps.filter(map => map.time <= now && event.teams.includes(map.winner)).flatMap(({time}) =>
      event.teams.map(team => ({team, time, tournament, tier: event.tier, region: event.ratingRegion ?? teamRegion(team)})));
  });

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
    const played = decided.filter(match => match.event.ratingRegion === region);
    const finals = played.filter(({event}) => event.edition && event.stage === 'Finals');
    const weeks = [...new Map(finals.map(result => [result.event.edition, result])).values()];
    const timeline = [...attendance.filter(entry => entry.region === region), ...played]
      .sort((a, b) => a.time - b.time);
    const active = new Set();
    const inactiveWeeks = new Map();
    const bonuses = new Map();
    let entryIndex = 0;
    const recordThrough = (cutoff) => {
      while (timeline[entryIndex] && timeline[entryIndex].time <= cutoff) {
        const entry = timeline[entryIndex++];
        if ('team' in entry) {
          const {team, time, tournament, tier} = entry;
          active.add(team);
          inactiveWeeks.delete(team);
          const weight = tierWeight(tier);
          if (!weight) continue;
          const earned = bonuses.get(team) ?? new Set();
          if (earned.has(tournament)) continue;
          earned.add(tournament);
          bonuses.set(team, earned);
          teamOn(board, team).rating += weight.attendance;
          changes.push({time, team, change: weight.attendance});
        } else {
          const {event, time, winner, loser} = entry;
          const weight = tierWeight(event.tier);
          if (weight) changes.push({time, winner, loser, change: applyResult(teamOn(board, winner), teamOn(board, loser), weight.k)});
        }
      }
    };
    for (const {time, event, winner} of weeks) {
      const knownTeams = new Set(board.keys());
      recordThrough(time);
      for (const team of knownTeams) {
        if (active.has(team)) continue;
        const previousWeeks = inactiveWeeks.get(team) ?? 0;
        const change = -inactiveWeekDecay * inactiveWeekDecayMultiplier ** previousWeeks;
        inactiveWeeks.set(team, previousWeeks + 1);
        teamOn(board, team).rating += change;
        changes.push({time, team, change});
      }
      if (event.edition) {
        champions.set(event.edition, {region, edition: event.edition, name: winner, url: event.sourceUrl, date: event.date});
      }
      active.clear();
    }
    recordThrough(now);

    titles.push(...champions.values());
    const latest = Math.max(...champions.keys());
    const current = champions.get(latest);
    let streak = 0;
    if (current) {
      for (let edition = latest; champions.get(edition)?.name === current.name; edition--) streak++;
    }
    const sorted = [...board.values()]
      .sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
    const isEstablished = team => team.wins + team.losses >= minimumProSeries;
    const editions = played.flatMap(result => result.event.edition && tierWeight(result.event.tier) ? [result.event.edition] : []);
    return {
      region,
      champion: current ? {...current, streak} : null,
      teams: sorted.filter(isEstablished),
      provisional: sorted.filter(team => !isEstablished(team)),
      firstEdition: editions.length ? Math.min(...editions) : null,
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
    if ('team' in result) {
      teamOn(board, result.team).rating += result.change;
      continue;
    }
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
