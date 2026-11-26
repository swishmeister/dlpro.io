import assert from 'node:assert/strict';
import test from 'node:test';
import {rateNightShift, rateScrimPatch} from '../lib/team-elo.mjs';
import {getMatchStatLeaders, leadingStatsFor} from '../lib/match-leaders.mjs';

const day = 24 * 60 * 60;
const game = (id, region, edition, bestOf, winnerName) => ({
  id: String(id), startTime: id * 60, duration: 30, winner: 0,
  event: {region, edition, tier: 'B', teams: region === 'NA' ? ['Cloud9', 'YFP'] : ['Leviathan', 'Buff Enjoyers'],
    winnerName, stage: 'Finals', sourceUrl: 'https://example.com', series: {id: 'final', bestOf}},
});

test('Night Shift rates a finished series once and tracks consecutive titles by region', () => {
  const completed = game(1, 'NA', 65, 3, 'Cloud9');
  const results = rateNightShift([
    completed, completed, game(2, 'NA', 65, 3, 'Cloud9'),
    game(3, 'NA', 66, 3, 'YFP'), game(4, 'EU', 65, 1, 'Leviathan'),
  ], [
    {region: 'NA', edition: 64, name: 'Melee Creeps', url: 'https://example.com'},
    {region: 'NA', edition: 62, name: 'Melee Creeps', url: 'https://example.com'},
    {region: 'EU', edition: 64, name: 'Buff Enjoyers', url: 'https://example.com'},
  ], name => name === 'Melee Creeps' ? 'Cloud9' : name);
  assert.equal(results.changes.filter(change => 'winner' in change).length, 2);
  const [na, eu] = results.standings;
  assert.equal(na.champion.name, 'Cloud9');
  assert.equal(na.champion.edition, 65);
  assert.equal(na.champion.streak, 2);
  assert.equal(na.teams.length, 0);
  assert.equal(na.provisional[0].rating, 1040);
  assert.equal(na.provisional[0].wins, 1);
  assert.equal(eu.champion.name, 'Leviathan');
  assert.equal(eu.champion.streak, 1);
});

test('Scrim Elo starts at the official patch baseline and counts qualifying results for the whole patch', () => {
  const match = (id, startTime, winner, playersA = 4, playersB = 4, opponent = 'YFP') => ({
    id, startTime, duration: 10, winner,
    sides: [{name: 'Cloud9', registeredPlayers: playersA}, {name: opponent, registeredPlayers: playersB}],
  });
  const baseline = [{name: 'Cloud9', rating: 1100}, {name: 'YFP', rating: 1000}];
  assert.deepEqual(rateScrimPatch([], baseline, day).teams,
    baseline.map(team => ({...team, wins: 0, losses: 0, change: 0})));

  const first = match('1', day, 1);
  const last = match('2', day * 9, 0, 6, 6, 'NTMR');
  const {rated, teams} = rateScrimPatch([
    last, first, first, match('3', day * 9, 0, 3, 6), match('4', day * 9, 0, 6, 6, null),
    match('5', day * 10 - 5, 0),
  ], baseline, day * 10);
  assert.equal(rated, 2);
  assert.deepEqual(teams.map(({name, wins, losses}) => [name, wins, losses]),
    [['Cloud9', 1, 1], ['YFP', 1, 0], ['NTMR', 0, 1]]);
  assert.ok(teams[0].change < 0);
  assert.equal(teams[0].rating, 1100 + teams[0].change);
  assert.ok(teams[1].rating > 1008);
  assert.ok(teams[2].rating < 1000);
  assert.deepEqual(rateScrimPatch([first, last], baseline, day * 10).teams, teams);
  assert.deepEqual(rateScrimPatch([], baseline, day * 20).teams.map(team => team.rating), [1100, 1000]);
});

test('bracket scores rate an official final even if a map replay is missing', () => {
  const saved = game(3, 'NA', 61, 3, 'Cloud9');
  saved.event.game = 2;
  const bracket = {id: 'final', name: 'Night Shift #61', tier: 'A', edition: 61, region: 'NA', stage: 'Finals',
    scheduledAt: 100, scheduled: '1970-01-01', teams: ['Cloud9', 'YFP'], bestOf: 3,
    games: [{game: 1, winner: 1, duration: 30}, {game: 2, winner: 1, duration: 30}]};
  const result = rateNightShift([saved], [], undefined, {brackets: [bracket]});
  assert.deepEqual(result.changes, [
    {time: 130, team: 'Cloud9', change: 20},
    {time: 130, team: 'YFP', change: 20},
    {time: 210, winner: 'Cloud9', loser: 'YFP', change: 20},
  ]);
  assert.equal(result.standings[0].champion.name, 'Cloud9');
});

test('completed weeks decay inactive teams while a C-tier appearance protects an active team', () => {
  const series = (id, edition, stage, teams, winner, time, name = `Night Shift #${edition}`, tier = 'B') =>
    ({...game(id, 'NA', edition, 1, winner), startTime: time,
      event: {...game(id, 'NA', edition, 1, winner).event, name, tier, stage, teams, series: {id: String(id), bestOf: 1}}});
  const result = rateNightShift([
    series(1, 1, 'Qualifier', ['Team Serious', 'Idle'], 'Team Serious', 100),
    series(2, 1, 'Challenger', ['YFP', 'team serious'], 'YFP', 200),
    series(3, 1, 'Finals', ['Cloud9', 'YFP'], 'Cloud9', 300),
    series(4, undefined, 'Finals', ['Team Serious', 'B challenger'], 'Team Serious', day * 3, 'Open Cup', 'C'),
    series(5, 2, 'Challenger', ['YFP', 'Direct'], 'YFP', day * 7 + 200),
    series(6, 2, 'Finals', ['Cloud9', 'YFP'], 'Cloud9', day * 7 + 300),
    series(7, 3, 'Qualifier', ['Idle', 'Direct'], 'Idle', day * 10),
  ], [], name => name.toLowerCase() === 'team serious' ? 'Team Serious' : name);
  const [board] = result.standings;
  assert.equal(board.teams.length, 0);
  const yfp = board.provisional.find(team => team.name === 'YFP');
  assert.equal(yfp.wins + yfp.losses, 4);
  assert.equal(board.provisional.find(team => team.name === 'Team Serious').wins, 1);
  assert.equal(board.provisional.some(team => team.name === 'team serious'), false);
  assert.equal(result.changes.find(change => 'winner' in change).change, 10);
  assert.ok(!result.changes.some(change => change.time === day * 3 + 30));
  assert.deepEqual(result.changes.filter(change => 'team' in change && change.change < 0), [
    {time: day * 7 + 330, team: 'Idle', change: -10},
  ]);
  assert.deepEqual(result.changes.filter(change => change.team === 'Team Serious'), [
    {time: 130, team: 'Team Serious', change: 15},
  ]);
});

test('consecutive inactive weeks multiply decay by 1.5 and official play resets it', () => {
  const finals = Array.from({length: 8}, (_, week) => ({
    ...game(week + 1, 'NA', week + 1, 1, 'Cloud9'), startTime: (week + 1) * day * 7,
  }));
  const appearance = (id, week, tier) => {
    const match = game(id, 'NA', undefined, 1, 'Idle');
    return {
      ...match, startTime: week * day * 7 - day,
      event: {...match.event, name: `Open Cup ${id}`, tier, teams: ['Idle', 'Opponent']},
    };
  };
  const {changes} = rateNightShift([...finals, appearance(100, 1, 'B'), appearance(101, 6, 'C')], []);
  const idleDecay = changes.filter(change => change.team === 'Idle' && change.change < 0);
  assert.deepEqual(idleDecay.map(({time, change}) => [time, change]), [
    [2 * day * 7 + 30, -10],
    [3 * day * 7 + 30, -15],
    [4 * day * 7 + 30, -22.5],
    [5 * day * 7 + 30, -33.75],
    [7 * day * 7 + 30, -10],
    [8 * day * 7 + 30, -15],
  ]);
});

test('pro ranking requires five completed series, with each best-of-three counting once', () => {
  const series = [
    ['YFP', 'Cloud9', 'YFP'],
    ['Cloud9', 'Cloud9'],
    ['YFP', 'YFP'],
    ['Cloud9', 'YFP', 'Cloud9'],
    ['Cloud9', 'Cloud9'],
  ];
  let id = 0;
  const maps = series.map((winners, index) => winners.map((winner, mapIndex) => {
    const match = game(++id, 'NA', 62 + index, 3, winner);
    match.event.game = mapIndex + 1;
    return match;
  }));
  const beforeCutoff = [
    {played: maps.slice(0, 3).flat(), completed: 3},
    {played: [...maps.slice(0, 4).flat(), maps[4][0]], completed: 4},
  ];
  for (const {played, completed} of beforeCutoff) {
    const board = rateNightShift(played, []).standings[0];
    assert.equal(board.teams.length, 0);
    assert.equal(board.provisional.length, 2);
    assert.ok(board.provisional.every(team => team.wins + team.losses === completed));
  }
  const board = rateNightShift(maps.flat(), []).standings[0];
  assert.equal(board.teams.length, 2);
  assert.ok(board.teams.every(team => team.wins + team.losses === 5));
  assert.equal(board.provisional.length, 0);
});

test('match leaders include ties and require complete, positive results', () => {
  const players = Array.from({length: 12}, (_, index) => ({
    kills: index < 2 ? 12 : 9,
    damage: index === 11 ? null : 100 - index,
    netWorth: index === 0 ? 50 : 30,
    assists: 12 - index,
    healing: 0,
  }));
  const leaders = getMatchStatLeaders(players);
  assert.deepEqual(leadingStatsFor(players[0], leaders), ['netWorth', 'kills', 'assists']);
  assert.deepEqual(leadingStatsFor(players[1], leaders), ['kills']);
  assert.deepEqual(leadingStatsFor(players[2], leaders), []);
  assert.deepEqual(getMatchStatLeaders(players.slice(0, 11)), {});
});
