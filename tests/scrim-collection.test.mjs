import assert from 'node:assert/strict';
import test from 'node:test';
import {collectScrims, mergeDirectoryRosters, registeredScrimTeams, rosterSides, scrimQuery} from '../lib/scrim-collection.mjs';
import {createTeamIdentity, teamSpellings} from '../lib/team-identity.mjs';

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

test('three teammates on one side qualifies, split, tied or duplicated rosters do not', () => {
  const rows = [
    game(1, [[91, 92, 93, 94, 95, 96], [1, 2, 3, 11, 81, 82]]),
    game(2, [[1, 2, 91, 92], [3, 4, 93, 94]]),
    game(3, [[1, 2, 3, 11, 12, 13], [93, 94, 95, 96, 97, 98]]),
    game(4, [[1, 2, 2, 11, 91, 92], [93, 94, 95, 96, 97, 98]]),
  ];
  const [match, ...others] = collectScrims({rows, teams, archivedIds: [], catalog});
  assert.deepEqual(others, []);
  assert.equal(match.id, '1');
  assert.equal(match.winner, 1);
  assert.equal(match.sides[0].name, null);
  assert.equal(match.sides[1].name, 'Cloud9');
  assert.equal(match.sides[1].registeredPlayers, 3);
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

test('hand-listed players join their directory team without dropping the rest of the roster', () => {
  const registered = [team('New Legacy', [1, 2, 3, 4]), team('YFP', [5, 6, 7])];
  const directory = [{name: 'New Legacy', roster: [{name: 'One', accountId: 1}, {name: 'Five', accountId: 5}, {name: 'Unlisted'}]}];
  const merged = mergeDirectoryRosters(registered, directory);
  assert.deepEqual(merged.map(entry => [entry.name, entry.players.map(player => player.accountId).sort((a, b) => a - b)]),
    [['New Legacy', [1, 2, 3, 4, 5]], ['YFP', [6, 7]]]);
});

test('roster sides need three rostered players of each team on opposite sides', () => {
  const accountTeams = new Map([[1, 'A'], [2, 'A'], [3, 'A'], [11, 'B'], [12, 'B'], [13, 'B']]);
  const lobby = (zero, one) => [...zero.map(account_id => ({account_id, team: 0})), ...one.map(account_id => ({account_id, team: 1}))];
  assert.deepEqual(rosterSides(lobby([11, 12, 13, 90], [1, 2, 3, 91]), ['A', 'B'], accountTeams), [1, 0]);
  assert.equal(rosterSides(lobby([1, 2, 90], [11, 12, 3]), ['A', 'B'], accountTeams), null);
  assert.equal(rosterSides(lobby([1, 2, 3], [11, 12, 13, 3]), ['A', 'A'], accountTeams), null);
});

test('team names that differ only in case share the most common spelling', () => {
  const spellings = teamSpellings(['mischief', 'Mischief', 'mischief', 'Headcrabs', 'headcrabs', 'Kastalia']);
  assert.deepEqual(spellings, {headcrabs: 'Headcrabs', mischief: 'mischief'});
  const {name} = createTeamIdentity([{name: 'AIMERZ+', slug: 'aimerz', aliases: ['Pulsar']}], spellings);
  assert.equal(name('MISCHIEF'), 'mischief');
  assert.equal(name('pulsar'), 'AIMERZ+');
  assert.equal(name('Kastalia'), 'Kastalia');
});
