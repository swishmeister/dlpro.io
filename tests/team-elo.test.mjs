import assert from 'node:assert/strict';
import test from 'node:test';
import {rateNightShift, rateScrimForm} from '../lib/team-elo.mjs';
import {getMatchStatLeaders, leadingStatsFor} from '../lib/match-leaders.mjs';

const day = 24 * 60 * 60;
const game = (id, region, edition, bestOf, winnerName) => ({
  id: String(id), startTime: id * 60, duration: 30, winner: 0,
  event: {region, edition, teams: region === 'NA' ? ['Cloud9', 'YFP'] : ['Leviathan', 'Buff Enjoyers'],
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
  assert.equal(results.changes.length, 2);
  const [na, eu] = results.standings;
  assert.equal(na.champion.name, 'Cloud9');
  assert.equal(na.champion.edition, 65);
  assert.equal(na.champion.streak, 2);
  assert.equal(na.teams[0].rating, 1516);
  assert.equal(na.teams[0].wins, 1);
  assert.equal(eu.champion.name, 'Leviathan');
  assert.equal(eu.champion.streak, 1);
});

test('Scrim form uses official Elo and needs four named core players on both teams', () => {
  const match = (id, startTime, winner, playersA = 4, playersB = 4, opponent = 'YFP') => ({
    id, startTime, duration: 10, winner,
    sides: [{name: 'Cloud9', registeredPlayers: playersA}, {name: opponent, registeredPlayers: playersB}],
  });
  const good = match('1', day * 9, 0);
  const {rated, teams} = rateScrimForm([
    good, good, match('2', day * 9, 0, 3, 6), match('3', day * 9, 0, 6, 6, null),
    match('4', day * 11, 0), match('5', day * 2, 1, 6, 6, 'NTMR'),
  ], [{time: day * 8, winner: 'Cloud9', loser: 'YFP', change: 16}], day * 10);
  assert.equal(rated, 1);
  assert.equal(teams.length, 2);
  assert.equal(teams[0].name, 'Cloud9');
  assert.equal(teams[0].wins, 1);
  assert.ok(teams[0].change > 0 && teams[0].change < 8);
  assert.equal(teams[0].rating, 1516 - 8 + teams[0].change);
  assert.equal(teams[1].change, -teams[0].change);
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
