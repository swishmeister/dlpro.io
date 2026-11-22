import assert from 'node:assert/strict';
import test from 'node:test';
import {makeRankedSnapshot, mergeRankedSnapshots, rankedQuery, trackedRoster, windowSeconds} from '../lib/ranked-collection.mjs';

test('Ranked snapshot tracks each Steam account once and keeps both teammates in a shared game', () => {
  const roster = trackedRoster([
    {startTime: 1, players: [{accountId: 22, name: 'Other'}, {accountId: 11, name: 'Old alias'}]},
    {startTime: 2, players: [{accountId: 11, name: 'Current alias'}]},
  ]);
  assert.deepEqual(roster, [{id: 11, name: 'Current alias'}, {id: 22, name: 'Other'}]);

  const end = Date.parse('2026-11-21T02:00:00Z') / 1000;
  const query = rankedQuery(roster, end - windowSeconds, end);
  assert.equal(query.get('account_ids'), '11,22');
  assert.equal(query.get('min_unix_timestamp'), String(end - windowSeconds));
  assert.equal(query.get('game_mode'), 'normal');
  assert.equal(query.get('match_mode'), 'ranked');
  assert.equal(query.get('extra_player_columns'), 'mvp_rank');

  const base = {
    match_id: 123,
    start_time: '2026-11-18 02:00:00',
    duration_s: 1300,
    match_mode: 'Ranked',
    game_mode: 'Normal',
    match_outcome: 'TeamWin',
    winning_team: 'Team0',
    players: [11, 22, 33].map(account_id => ({
      account_id, hero_id: 1, team: 'Team0', mvp_rank: account_id === 11 ? 1 : null,
    })),
  };
  const snapshot = makeRankedSnapshot({
    rows: [
      base,
      base,
      {...base, match_id: 124, start_time: '2026-11-18 01:59:59'},
      {...base, match_id: 125, start_time: end + 1},
      {...base, match_id: 126, match_mode: 'PrivateLobby'},
      {...base, match_id: 127, game_mode: 'StreetBrawl'},
      {...base, match_id: 128, not_scored: true},
    ],
    roster,
    catalog: {heroes: {1: {name: 'Hero', image: ''}}, items: {}},
    patchNotes: [{title: 'Gameplay Update', pub_date: '2026-11-17T23:00:00Z'}],
    end,
  });
  assert.deepEqual(snapshot.matches.map(match => match.id), ['123-11', '123-22']);
  assert.equal(snapshot.matches[0].playedAt, snapshot.start);
  assert.deepEqual(snapshot.matches.map(match => match.mvp), [true, false]);
  assert(snapshot.matches.every(match => match.won && match.patch === snapshot.patches[0].id));

  const patchStart = Date.parse('2026-11-17T23:00:00Z') / 1000;
  const backfill = makeRankedSnapshot({
    rows: [{...base, start_time: patchStart}, {...base, match_id: 129, start_time: patchStart - 1}],
    roster,
    catalog: {heroes: {1: {name: 'Hero', image: ''}}, items: {}},
    patchNotes: [{title: 'Gameplay Update', pub_date: '2026-11-17T23:00:00Z'}],
    start: patchStart,
    end,
  });
  assert.equal(Number(rankedQuery(roster, patchStart, end).get('min_unix_timestamp')), patchStart);
  assert.equal(backfill.start, '2026-11-17T23:00:00.000Z');
  assert.deepEqual(backfill.matches.map(match => match.id), ['123-11', '123-22']);
});

test('Incremental refresh retains earlier ranked games and replaces overlapping appearances', () => {
  const playedAt = '2026-11-21T00:00:00Z';
  const patch = {id: '2026-11-17T23:00:00Z', name: 'Gameplay Update'};
  const row = {id: '123-11', matchId: '123', accountId: 11, patch: patch.id, playedAt, player: 'Old alias', won: false};
  const expired = {...row, id: '122-11', matchId: '122', playedAt: '2026-11-01T00:00:00Z'};
  const retained = {...row, id: '121-11', matchId: '121', playedAt: '2026-11-20T00:00:00Z'};
  const newTeammate = {...row, id: '123-22', accountId: 22, won: true};
  const refreshed = mergeRankedSnapshots(
    {matches: [expired, retained, row], patches: [patch]},
    [{matches: [{...row, won: true}, newTeammate], patches: [patch]}],
    {
      roster: [{id: 11, name: 'Current alias'}, {id: 22, name: 'Teammate'}],
      patchNotes: [],
      start: Date.parse('2026-11-05T00:00:00Z') / 1000,
      end: Date.parse('2026-11-22T00:00:00Z') / 1000,
    },
  );
  assert.deepEqual(refreshed.matches.map(match => [match.id, match.player, match.won]), [
    ['123-11', 'Current alias', true],
    ['123-22', 'Teammate', true],
    ['121-11', 'Current alias', false],
  ]);
  assert.deepEqual(refreshed.patches, [patch]);
});
