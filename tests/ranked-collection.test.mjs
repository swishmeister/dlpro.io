import assert from 'node:assert/strict';
import test from 'node:test';
import {makeRankedSnapshot, mergeRankedSnapshots, rankedPatches, rankedQuery, trackedRoster, windowSeconds} from '../lib/ranked-collection.mjs';
import {countRankedMatches, isNewPatch, rankHeroTiers, rankHeroes} from '../lib/ranked.ts';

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
  assert.equal(query.get('only_filtered_players'), 'false');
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
      final_stats: {boss_damage: account_id === 11 ? 18443 : 0},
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
  assert.deepEqual(snapshot.matches.map(match => match.objectiveDamage), [18443, 0]);
  assert(snapshot.matches.every(match => match.topObjectiveDamage === null));
  assert(snapshot.matches.every(match => match.won && match.patch === snapshot.patches[0].id));

  const patchStart = Date.parse('2026-11-17T23:00:00Z') / 1000;
  const fullRoster = [...base.players, ...Array.from({length: 9}, (_, i) => ({
    account_id: 100 + i, hero_id: 1, team: i < 3 ? 'Team0' : 'Team1',
    final_stats: {boss_damage: i === 8 ? 22178 : 0},
  }))].map(player => ({
    ...player,
    kills: [11, 108].includes(player.account_id) ? 9 : 4,
    assists: player.account_id === 22 ? 18 : 7,
    net_worth: player.account_id === 108 ? 51230 : 32000,
    final_stats: {...player.final_stats, kills: 4, player_damage: player.account_id === 11 ? 56000 : 42000, player_healing: 0},
  }));
  const backfill = makeRankedSnapshot({
    rows: [{...base, start_time: patchStart, players: fullRoster}, {...base, match_id: 129, start_time: patchStart - 1}],
    roster,
    catalog: {heroes: {1: {name: 'Hero', image: ''}}, items: {}},
    patchNotes: [{title: 'Gameplay Update', pub_date: '2026-11-17T23:00:00Z'}],
    start: patchStart,
    end,
  });
  assert.equal(Number(rankedQuery(roster, patchStart, end).get('min_unix_timestamp')), patchStart);
  assert.equal(backfill.start, '2026-11-17T23:00:00.000Z');
  assert.deepEqual(backfill.matches.map(match => match.id), ['123-11', '123-22']);
  assert(backfill.matches.every(match => match.topObjectiveDamage === 22178));
  assert.deepEqual(backfill.matches.map(match => match.leadingStats), [['kills', 'damage'], ['assists']]);
});

test('Incremental refresh retains earlier ranked games and replaces overlapping appearances', () => {
  const playedAt = '2026-11-21T00:00:00Z';
  const patch = {id: '2026-11-17T23:00:00Z', name: 'Gameplay Update'};
  const row = {id: '123-11', matchId: '123', accountId: 11, patch: patch.id, playedAt, player: 'Old alias', won: false, objectiveDamage: 2048, topObjectiveDamage: 6000};
  const expired = {...row, id: '122-11', matchId: '122', playedAt: '2026-11-01T00:00:00Z'};
  const retained = {...row, id: '121-11', matchId: '121', playedAt: '2026-11-20T00:00:00Z'};
  const newTeammate = {...row, id: '123-22', accountId: 22, won: true, objectiveDamage: 0};
  const refreshed = mergeRankedSnapshots(
    {matches: [expired, retained, row], patches: [patch]},
    [{matches: [{...row, won: true, objectiveDamage: null, topObjectiveDamage: null}, newTeammate], patches: [patch]}],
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
  assert.deepEqual(refreshed.matches.map(match => match.objectiveDamage), [2048, 0, 2048]);
  assert(refreshed.matches.every(match => match.topObjectiveDamage === 6000));
});

test('The newest published patch is available before any tracked games arrive', () => {
  const previousPatch = {id: '2026-11-05T05:02:30Z', name: 'Minor Update'};
  const patch = {id: '2026-11-26T17:21:48Z', name: 'Gameplay Update'};
  const patchNotes = [
    {title: patch.name, pub_date: patch.id},
    {title: 'Future Update', pub_date: '2026-11-27T17:00:00Z'},
  ];
  const end = Date.parse(patch.id) / 1000;
  const snapshot = makeRankedSnapshot({rows: [], roster: [], catalog: {}, patchNotes, end});
  assert.deepEqual(snapshot.patches, [patch]);
  assert.deepEqual(snapshot.matches, []);

  const previous = {matches: [], patches: [previousPatch]};
  const refreshed = mergeRankedSnapshots(previous, [snapshot], {roster: [], patchNotes, start: end - 10, end});
  assert.deepEqual(refreshed.patches, [patch, previousPatch]);
  assert.deepEqual(refreshed.matches, []);

  const savedMatch = {id: '123-11', matchId: '123', accountId: 11, patch: previousPatch.id};
  const reclassified = mergeRankedSnapshots({
    patches: [previousPatch],
    matches: [
      {...savedMatch, playedAt: new Date(end * 1000).toISOString()},
      {...savedMatch, id: '122-11', matchId: '122', playedAt: new Date((end - 1) * 1000).toISOString()},
    ],
  }, [], {roster: [{id: 11, name: 'Player'}], patchNotes, start: end - 10, end});
  assert.deepEqual(reclassified.matches.map(match => match.patch), [patch.id, previousPatch.id]);
});

test('A patch is new until it has 100 unique ranked matches', () => {
  const patch = '2026-11-26T17:21:48Z';
  const matches = Array.from({length: 99}, (_, index) => ({matchId: String(index), patch}));
  matches.push({...matches[0]}, {matchId: '99', patch: '2026-11-05T05:02:30Z'});

  assert.equal(countRankedMatches(matches, patch), 99);
  assert.equal(isNewPatch(countRankedMatches(matches, patch)), true);
  assert.equal(isNewPatch(countRankedMatches([], patch)), true);

  matches.push({matchId: '100', patch});
  assert.equal(countRankedMatches(matches, patch), 100);
  assert.equal(isNewPatch(countRankedMatches(matches, patch)), false);
});

test('Hero trends use the newest 45% of unique games in each patch and the 35/10/55 weights', () => {
  const heroA = {id: 1, name: 'Hero A', image: ''};
  const heroB = {id: 2, name: 'Hero B', image: ''};
  const heroC = {id: 3, name: 'Hero C', image: ''};
  const match = (id, hero, won, patch = 'selected') => ({
    matchId: String(id), hero, won, patch,
    playedAt: new Date(Date.UTC(2026, 10, patch === 'selected' ? 22 : 1, 0, 0, id === 6 ? 5 : id)).toISOString(),
  });
  const matches = [
    ...[1, 2, 3, 4, 5, 9].map((id, index) => match(id, heroA, index < 3)),
    ...[6, 7, 8, 9, 10].map((id, index) => match(id, heroB, index < 3)),
    match(8, heroC, false),
  ];

  const [recentLeader, overallLeader, otherHero] = rankHeroes(matches);
  assert.equal(recentLeader.hero, heroB);
  assert.equal(recentLeader.presence, 5 / 12);
  assert.equal(recentLeader.winRate, 3 / 5);
  assert.equal(recentLeader.recentPresence, 5 / 7);
  assert.equal(recentLeader.score, 10 * (5 / 6) + 35 + 33);
  assert.equal(overallLeader.hero, heroA);
  assert.equal(overallLeader.recentPresence, 1 / 7);
  assert.equal(overallLeader.score, 44.5);
  assert.equal(otherHero.recentPresence, 1 / 7);

  const allPatches = rankHeroes([...matches, match(20, heroC, true, 'older')]);
  assert.equal(allPatches.find(trend => trend.hero === heroC).recentPresence, 1 / 4);
  assert.deepEqual(rankHeroes([]), []);
});

test('Hero tiers follow the score distribution and use separate pick and win-rate cutoffs', () => {
  const scores = [100, 78, 65, 60, 58, 50, 48, 40, 30, 20, 101, 102];
  const trends = scores.map((score, index) => {
    const id = index + 1;
    const hero = {id, name: `Hero ${id}`, image: ''};
    const games = id === 12 ? 4 : 100;
    const wins = id === 12 ? 0 : id === 11 ? 44 : 45;
    return {hero, games, wins, presence: 0.1, recentPresence: 0.1, winRate: wins / games, score};
  });
  const unpicked = {id: 13, name: 'Unpicked hero', image: ''};
  const tiers = rankHeroTiers([...trends].reverse(), [trends[0].hero, unpicked, unpicked]);

  assert.deepEqual(tiers.map(({tier, heroes}) => [tier, heroes.map(({hero}) => hero.id)]), [
    ['S', [1]], ['A', [2]], ['B', [3, 4, 5, 6, 7]], ['C', [8, 9, 10]],
    ['D', [11]], ['F', [13]], ['U', [12]],
  ]);
  assert.deepEqual(tiers.find(({tier}) => tier === 'F').heroes, [{hero: unpicked, games: 0, presence: 0, winRate: null}]);
  assert.deepEqual(rankHeroTiers([], [unpicked]), []);

  const tied = rankHeroTiers(trends.slice(0, 3).map(trend => ({...trend, score: 0.1})), []);
  assert.deepEqual(tied.filter(({heroes}) => heroes.length).map(({tier}) => tier), ['B']);

  const crowdedTop = rankHeroTiers(Array.from({length: 25}, (_, index) => ({
    ...trends[0], hero: {id: index, name: `Hero ${index}`, image: ''}, score: index < 5 ? 100 : 10,
  })), []);
  assert.equal(crowdedTop.find(({tier}) => tier === 'S').heroes.length, 4);
  assert.equal(crowdedTop.find(({tier}) => tier === 'A').heroes.length, 1);
});

test('A small follow-up patch is combined with the patch before it', () => {
  const folded = '2026-11-28T02:33:46Z', base = '2026-11-26T17:21:48Z';
  const patchNotes = [
    {title: 'Minor Update - 11-27-2026', pub_date: folded},
    {title: 'Minor Update - 11-26-2026', pub_date: base},
  ];
  const match = (id, playedAt, patch) => ({id, matchId: id, accountId: 1, playedAt, patch, build: {items: []}});
  const previous = {
    start: '2026-11-20T00:00:00.000Z', end: '2026-11-28T10:00:00.000Z', roster: [{id: 1, name: 'A'}],
    patches: [{id: folded, name: 'Minor Update - 11-27-2026'}, {id: base, name: 'Minor Update - 11-26-2026'}],
    matches: [match('2', '2026-11-28T05:00:00.000Z', folded), match('1', '2026-11-27T05:00:00.000Z', base)],
  };
  const start = Date.parse(previous.start) / 1000, end = Date.parse(previous.end) / 1000;
  const merged = mergeRankedSnapshots(previous, [], {roster: previous.roster, patchNotes, start, end});
  assert.deepEqual(merged.patches, [{id: base, name: 'Minor Updates - 11-26 & 11-27-2026'}]);
  assert.deepEqual(merged.matches.map(entry => entry.patch), [base, base]);
});

test('The November 30 follow-up shares the November 29 patch window', () => {
  const earlier = '2026-11-26T17:21:48Z';
  const base = '2026-11-30T02:04:28Z';
  const followUp = '2026-11-30T15:23:43Z';
  const patchNotes = [
    {title: 'Minor Update - 11-30-2026', pub_date: followUp},
    {title: 'Minor Update - 11-29-2026', pub_date: base},
    {title: 'Minor Update - 11-27-2026', pub_date: '2026-11-28T02:33:46Z'},
    {title: 'Minor Update - 11-26-2026', pub_date: earlier},
  ];
  const expectedPatches = [
    {id: base, name: 'Minor Updates - 11-29 & 11-30-2026'},
    {id: earlier, name: 'Minor Updates - 11-26 & 11-27-2026'},
  ];
  assert.deepEqual(rankedPatches(patchNotes).map(({id, name}) => ({id, name})), expectedPatches);

  const roster = [{id: 1, name: 'A'}];
  const previous = {
    patches: patchNotes.map(({pub_date, title}) => ({id: pub_date, name: title})),
    matches: [
      {id: '3', matchId: '3', accountId: 1, playedAt: followUp, patch: followUp},
      {id: '2', matchId: '2', accountId: 1, playedAt: base, patch: base},
      {id: '1', matchId: '1', accountId: 1, playedAt: '2026-11-30T02:04:27Z', patch: earlier},
    ],
  };
  const merged = mergeRankedSnapshots(previous, [], {
    roster, patchNotes, start: Date.parse(earlier) / 1000, end: Date.parse(followUp) / 1000,
  });
  assert.deepEqual(merged.patches, expectedPatches);
  assert.deepEqual(merged.matches.map(({id, patch}) => [id, patch]), [['3', base], ['2', base], ['1', earlier]]);
});

test('A small follow-up patch is combined with the patch before it', () => {
  const folded = '2026-11-28T02:33:46Z', base = '2026-11-26T17:21:48Z';
  const patchNotes = [
    {title: 'Minor Update - 11-27-2026', pub_date: folded},
    {title: 'Minor Update - 11-26-2026', pub_date: base},
  ];
  const match = (id, playedAt, patch) => ({id, matchId: id, accountId: 1, playedAt, patch, build: {items: []}});
  const previous = {
    start: '2026-11-20T00:00:00.000Z', end: '2026-11-28T10:00:00.000Z', roster: [{id: 1, name: 'A'}],
    patches: [{id: folded, name: 'Minor Update - 11-27-2026'}, {id: base, name: 'Minor Update - 11-26-2026'}],
    matches: [match('2', '2026-11-28T05:00:00.000Z', folded), match('1', '2026-11-27T05:00:00.000Z', base)],
  };
  const start = Date.parse(previous.start) / 1000, end = Date.parse(previous.end) / 1000;
  const merged = mergeRankedSnapshots(previous, [], {roster: previous.roster, patchNotes, start, end});
  assert.deepEqual(merged.patches, [{id: base, name: 'Minor Updates - 11-26 & 11-27-2026'}]);
  assert.deepEqual(merged.matches.map(entry => entry.patch), [base, base]);
});

test('The November 30 follow-up shares the November 29 patch window', () => {
  const earlier = '2026-11-26T17:21:48Z';
  const base = '2026-11-30T02:04:28Z';
  const followUp = '2026-11-30T15:23:43Z';
  const patchNotes = [
    {title: 'Minor Update - 11-30-2026', pub_date: followUp},
    {title: 'Minor Update - 11-29-2026', pub_date: base},
    {title: 'Minor Update - 11-27-2026', pub_date: '2026-11-28T02:33:46Z'},
    {title: 'Minor Update - 11-26-2026', pub_date: earlier},
  ];
  const expectedPatches = [
    {id: base, name: 'Minor Updates - 11-29 & 11-30-2026'},
    {id: earlier, name: 'Minor Updates - 11-26 & 11-27-2026'},
  ];
  assert.deepEqual(rankedPatches(patchNotes).map(({id, name}) => ({id, name})), expectedPatches);

  const roster = [{id: 1, name: 'A'}];
  const previous = {
    patches: patchNotes.map(({pub_date, title}) => ({id: pub_date, name: title})),
    matches: [
      {id: '3', matchId: '3', accountId: 1, playedAt: followUp, patch: followUp},
      {id: '2', matchId: '2', accountId: 1, playedAt: base, patch: base},
      {id: '1', matchId: '1', accountId: 1, playedAt: '2026-11-30T02:04:27Z', patch: earlier},
    ],
  };
  const merged = mergeRankedSnapshots(previous, [], {
    roster, patchNotes, start: Date.parse(earlier) / 1000, end: Date.parse(followUp) / 1000,
  });
  assert.deepEqual(merged.patches, expectedPatches);
  assert.deepEqual(merged.matches.map(({id, patch}) => [id, patch]), [['3', base], ['2', base], ['1', earlier]]);
});
