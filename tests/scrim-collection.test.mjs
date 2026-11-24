import assert from 'node:assert/strict';
import test from 'node:test';
import {collectScrims, registeredScrimTeams, scrimQuery} from '../lib/scrim-collection.mjs';

const catalog = {heroes: {1: {name: 'Abrams', image: '/abrams.webp'}}};
const players = (ids, team) => ids.map(account_id => ({account_id, team, hero_id: 1}));
const game = (match_id, sides, overrides = {}) => ({
  match_id, match_mode: 'PrivateLobby', start_time: '2026-11-24 01:44:54', duration_s: 2078,
  winning_team: 'Team1', match_outcome: 'TeamWin',
  players: [...players(sides[0], 'Team0'), ...players(sides[1], 'Team1')],
  ...overrides,
});
const team = (name, ids) => ({name, players: ids.map(accountId => ({accountId, name: `Player ${accountId}`}))});
const teams = [team('Cloud9', [1, 2, 3, 4, 5, 6]), team('Kastalia', [11, 12, 13, 14, 15, 16])];

test('rosters use the most recent Night Shift team and deduplicate accounts', () => {
  const archive = [
    {startTime: 100, event: {teamNames: {0: 'Old'}}, players: [{accountId: 1, name: 'Previous', team: 0}]},
    {startTime: 200, event: {teamNames: {1: 'Current'}}, players: [{accountId: 1, name: 'Latest', team: 1}]},
  ];
  assert.deepEqual(registeredScrimTeams(archive), [{name: 'Current', players: [{accountId: 1, name: 'Latest'}]}]);
});

test('exactly four teammates on one side qualifies, split or mixed rosters do not', () => {
  const rows = [
    game(1, [[91, 92, 93, 94, 95, 96], [1, 2, 3, 4, 81, 82]]),
    game(2, [[1, 2, 91, 92], [3, 4, 93, 94]]),
    game(3, [[1, 2, 11, 12, 91, 92], [93, 94, 95, 96, 97, 98]]),
    game(4, [[1, 2, 2, 3, 91, 92], [93, 94, 95, 96, 97, 98]]),
  ];
  const [match, ...others] = collectScrims({rows, teams, archivedIds: [], catalog});
  assert.deepEqual(others, []);
  assert.equal(match.id, '1');
  assert.equal(match.winner, 1);
  assert.equal(match.sides[0].name, null);
  assert.equal(match.sides[1].registeredPlayers, 4);
  assert.equal(new Date(match.startTime * 1000).toISOString(), '2026-11-24T01:44:54.000Z');
});

test('refresh excludes archived tournaments and non-custom games, retains historical scrims, and deduplicates', () => {
  const sides = [[1, 2, 3, 4, 5, 6], [11, 12, 13, 14, 15, 16]];
  const previous = collectScrims({rows: [game(1, sides), game(2, sides)], teams, archivedIds: [], catalog});
  const result = collectScrims({rows: [
    game(2, sides), game(3, sides), game(3, sides),
    game(4, sides, {match_mode: 'Ranked'}), game(5, sides, {match_outcome: 'Abandoned'}),
  ], teams, archivedIds: ['2'], catalog, previous});
  assert.deepEqual(result.map(match => match.id), ['1', '3']);
  assert.deepEqual(result[1].sides.map(side => side.name), ['Cloud9', 'Kastalia']);
});

test('provider query requests full lineups for private lobbies', () => {
  const query = scrimQuery([1, 2], 10, 20, 50);
  assert.equal(query.get('match_mode'), 'private_lobby');
  assert.equal(query.get('account_ids'), '1,2');
  assert.equal(query.get('only_filtered_players'), 'false');
  assert.equal(query.get('max_match_id'), '50');
});
