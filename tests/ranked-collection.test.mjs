import assert from 'node:assert/strict';
import test from 'node:test';
import {makeRankedSnapshot, playerRegions, mergeRankedSnapshots, rankedPatches, isSteamPost, rankedQuery, steamUpdatePosts, trackedRoster, visualUpdateNotes, visualUpdatesWithPosts, withSteamPosts, windowSeconds} from '../lib/ranked-collection.mjs';
import {joinRankedStaticFiles, rankedStaticFiles} from '../lib/ranked-static.mjs';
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
      {...base, banned_hero_ids: [7, 12, 0, 'x']},
      base,
      {...base, match_id: 124, start_time: '2026-11-18 01:59:59', banned_hero_ids: [3, 4, 5, 6]},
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
  // Bans are kept only for stored matches; the second read of match 123 has none and doesn't erase the first.
  assert.deepEqual(snapshot.bans, {123: [7, 12]});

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
    {matches: [expired, retained, row], patches: [patch], bans: {122: [1, 2, 3, 4], 121: [5, 6, 7, 8]}},
    [{matches: [{...row, won: true, objectiveDamage: null, topObjectiveDamage: null}, newTeammate], patches: [patch], bans: {123: [9, 10, 11, 12]}}],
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
  // Bans of the expired match go with it; bans read in either snapshot are kept.
  assert.deepEqual(refreshed.bans, {123: [9, 10, 11, 12], 121: [5, 6, 7, 8]});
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

test('Hero trends use the newest 45% of unique games in each patch for pick rate', () => {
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
  assert.equal(recentLeader.presence, 5 / 10); // in 5 of the 10 matches
  assert.equal(recentLeader.winRate, 3 / 5);
  assert.equal(recentLeader.recentPresence, 1); // in all 5 of the newest 45% of matches
  // Hero B's 3-2 record is scored with 50 extra games at the sample's 50% win rate: 28 wins in 55.
  assert.equal(recentLeader.scoredWinRate, 28 / 55);
  assert.equal(recentLeader.banRate, null);
  assert.equal(overallLeader.hero, heroA);
  assert.equal(overallLeader.recentPresence, 1 / 5);
  assert.equal(otherHero.recentPresence, 1 / 5);
  // Scores are centred on 50 for the sample's average hero.
  assert.ok(Math.abs((recentLeader.score + overallLeader.score + otherHero.score) / 3 - 50) < 1e-9);

  const allPatches = rankHeroes([...matches, match(20, heroC, true, 'older')]);
  assert.equal(allPatches.find(trend => trend.hero === heroC).recentPresence, 2 / 6); // 1 newest match in the older patch joins the 5 in the selected one
  assert.deepEqual(rankHeroes([]), []);
});

test('Hero trends weigh win rate 60%, reward bigger samples, and count bans once enough matches have them', () => {
  const pick = (matchId, hero, won) => ({matchId: String(matchId), hero, won, patch: 'p', playedAt: new Date(Date.UTC(2026, 10, 1, 0, 0, matchId)).toISOString()});
  const hero = id => ({id, name: `Hero ${id}`, image: ''});
  const [steady, streaky, banned, plain] = [1, 2, 3, 4].map(hero);
  // Steady wins 65 of 100, streaky 7 of 10: the bigger sample earns the higher scored win rate.
  const picks = [
    ...Array.from({length: 100}, (_, i) => pick(1000 + i, steady, i < 65)),
    ...Array.from({length: 10}, (_, i) => pick(100 + i, streaky, i < 7)),
    ...Array.from({length: 20}, (_, i) => pick(200 + i, banned, i < 10)),
    ...Array.from({length: 20}, (_, i) => pick(300 + i, plain, i < 10)),
  ];
  const trends = rankHeroes(picks);
  const find = (list, entry) => list.find(trend => trend.hero === entry);
  assert.ok(find(trends, steady).scoredWinRate > find(trends, streaky).scoredWinRate);
  assert.equal(find(trends, banned).score, find(trends, plain).score);

  // Win rate outweighs pick rate: the same picks with a better record score higher.
  const better = rankHeroes(picks.map(entry => entry.hero === banned ? {...entry, won: true} : entry));
  assert.ok(find(better, banned).score > find(better, plain).score);

  // 19 matches with known bans are not enough; 20 are, and then the often-banned hero ranks higher.
  const bansFor = count => Object.fromEntries(Array.from({length: count}, (_, i) => [String(1000 + i), [banned.id, 9]]));
  const few = rankHeroes(picks, bansFor(19));
  assert.ok(few.every(trend => trend.banRate === null));
  const enough = rankHeroes(picks, bansFor(20));
  assert.equal(find(enough, banned).banRate, 1);
  assert.equal(find(enough, plain).banRate, 0);
  assert.ok(find(enough, banned).score > find(enough, plain).score);
});

test('Hero tiers split ranked heroes by rank so every tier is filled', () => {
  // Hero 21 has too few picks to rank; the rest are scored 100 (best) down to 81.
  const trends = Array.from({length: 21}, (_, index) => {
    const id = index + 1;
    const hero = {id, name: `Hero ${id}`, image: ''};
    const games = id === 21 ? 4 : 100;
    return {hero, games, wins: games / 2, presence: 0.1, recentPresence: 0.1, winRate: 0.5, score: 101 - id};
  });
  const unpicked = {id: 30, name: 'Unpicked hero', image: ''};
  const tiers = rankHeroTiers([...trends].reverse(), [trends[0].hero, unpicked, unpicked]);
  const range = (from, to) => Array.from({length: to - from + 1}, (_, index) => from + index);

  // 20 ranked heroes at 10/20/35/20/15%.
  assert.deepEqual(tiers.map(({tier, heroes}) => [tier, heroes.map(({hero}) => hero.id)]), [
    ['S', [1, 2]], ['A', range(3, 6)], ['B', range(7, 13)], ['C', range(14, 17)],
    ['D', [18, 19, 20]], ['F', [30]], ['U', [21]],
  ]);
  assert.deepEqual(tiers.find(({tier}) => tier === 'F').heroes, [{hero: unpicked, games: 0, presence: 0, winRate: null, banRate: null}]);
  assert.deepEqual(rankHeroTiers([], [unpicked]), []);

  // One runaway leader must not empty the tiers below it.
  const runaway = rankHeroTiers(trends.map(trend => trend.hero.id === 1 ? {...trend, score: 1000} : trend), []);
  assert.ok(runaway.slice(0, 5).every(({heroes}) => heroes.length > 0));

  const tied = rankHeroTiers(trends.slice(0, 3).map(trend => ({...trend, score: 0.1})), []);
  assert.deepEqual(tied.filter(({heroes}) => heroes.length).map(({tier}) => tier), ['B']);

  const lowWinRateLeader = rankHeroTiers(trends.map(trend => trend.hero.id === 1 ? {...trend, winRate: 0.4} : trend), []);
  assert.deepEqual(lowWinRateLeader[0].heroes.map(({hero}) => hero.id), [1, 2]);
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

test('The ranked snapshot is published as static files that rebuild it exactly', () => {
  const patchA = {id: '2026-11-30T02:04:28Z', name: 'A'}, patchB = {id: '2026-11-26T17:21:48Z', name: 'B'};
  const empty = {id: '2026-11-05T05:02:30Z', name: 'Empty'};
  const row = (matchId, accountId, patch, minute) => ({
    id: `${matchId}-${accountId}`, matchId: String(matchId), accountId, patch,
    playedAt: new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString(), padding: 'x'.repeat(4000),
  });
  // Enough rows that patch A (about 13 MB) is split into two parts.
  const matches = [
    ...Array.from({length: 3300}, (_, i) => row(1000 + i, i % 2 ? 11 : 22, patchA.id, 500 + i)),
    row(5, 11, patchB.id, 10), row(5, 22, patchB.id, 10),
  ].sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId) || a.accountId - b.accountId);
  const snapshot = {start: 's', end: 'e', roster: [{id: 11, name: 'A'}], patches: [patchA, patchB, empty], matches, bans: {5: [1, 2], 1000: [3, 4]}};

  const files = rankedStaticFiles(snapshot);
  const index = JSON.parse(files[0].body);
  assert.equal(files[0].name, 'index.json');
  assert.deepEqual(index.files, ['2026-11-30T02-04-28Z.1.json', '2026-11-30T02-04-28Z.2.json', '2026-11-26T17-21-48Z.json']);
  // The empty older patch isn't offered; the newest patch always is.
  assert.deepEqual(index.patches, [patchA, patchB]);
  assert(files.every(file => file.body.length < 11 * 1024 * 1024));

  const parts = files.slice(1).map(file => JSON.parse(file.body));
  assert.deepEqual(joinRankedStaticFiles(index, parts), {...snapshot, patches: [patchA, patchB]});
});

test('Patches link to their Steam post, a combined patch to its newest post, and keep a link once known', () => {
  const steam = id => `https://store.steampowered.com/news/app/1422450/view/${id}`;
  const base = '2026-11-30T02:04:28Z', followUp = '2026-11-30T15:23:43Z', earlier = '2026-11-26T17:21:48Z';
  const patchNotes = [
    {title: 'Minor Update - 11-30-2026', pub_date: followUp, link: steam(2)},
    {title: 'Minor Update - 11-29-2026', pub_date: base, link: steam(1)},
    {title: 'Minor Update - 11-26-2026', pub_date: earlier, link: 'javascript:alert(1)'},
  ];
  assert.deepEqual(rankedPatches(patchNotes).map(({id, link}) => ({id, link})),
    [{id: base, link: steam(2)}, {id: earlier, link: undefined}]);

  const previous = {matches: [], patches: [{id: earlier, name: 'Minor Update - 11-26-2026', link: steam(0)}]};
  const end = Date.parse('2026-12-01T00:00:00Z') / 1000;
  const merged = mergeRankedSnapshots(previous, [], {roster: [], patchNotes, start: end - 10, end});
  assert.deepEqual(merged.patches, [
    {id: base, name: 'Minor Updates - 11-29 & 11-30-2026', link: steam(2)},
    {id: earlier, name: 'Minor Update - 11-26-2026', link: steam(0)},
  ]);
});

test('Patches link to their Steam post and thumbnail, matched by date, title or posting time', () => {
  const capsule = name => `${name.repeat(40).slice(0, 40)}.png`;
  const event = (gid, name, date, image, clan = '103582791474686175') => ({gid, event_name: ` ${name}`, clan_steamid: clan,
    rtime32_start_time: Date.parse(date) / 1000, jsondata: JSON.stringify({localized_capsule_image: [image ?? null]})});
  const posts = steamUpdatePosts({events: [
    event('12', 'Minor Update - 11-30-2026', '2026-11-30T15:26:00Z', capsule('a')),
    event('11', 'Minor Update - 11-29-2026', '2026-11-30T02:05:00Z', capsule('a')),
    event('10', 'Halloween 2026 + Gameplay Update', '2026-10-30T20:52:00Z', capsule('b')),
    event('9', 'Paint the Town', '2026-10-16T00:00:00Z', capsule('c')),
    event('8', 'Gameplay Update - 05-22-2026', '2026-05-28T00:00:00Z', '../evil.png'),
    event('7', 'Minor Update - 01-01-2026', '2026-01-01T00:00:00Z', capsule('d'), '103582791429521409'),
  ]});
  const view = gid => `https://store.steampowered.com/news/app/1422450/view/${gid}`;
  const image = name => `https://clan.fastly.steamstatic.com/images/45164767/${capsule(name)}`;
  assert.deepEqual(posts.map(post => post.name), ['Minor Update - 11-30-2026', 'Minor Update - 11-29-2026',
    'Halloween 2026 + Gameplay Update', 'Gameplay Update - 05-22-2026']);

  const forum = 'https://forums.playdeadlock.com/threads/03-25-2026-update.121766/';
  const patches = withSteamPosts([
    {id: '2026-11-30T02:04:28Z', name: 'Minor Updates - 11-29 & 11-30-2026'},
    {id: '2026-10-30T20:51:49Z', name: 'Halloween 2026 + Gameplay Update', link: 'https://example.com/old'},
    {id: '2026-05-22T19:00:00Z', name: '05-22-2026 Update', link: 'https://forums.playdeadlock.com/threads/x/'},
    {id: '2026-03-25T19:00:00Z', name: '03-25-2026 Update', link: forum},
    {id: 'unknown', name: 'Patch unknown'},
  ], posts);
  assert.deepEqual(patches, [
    {id: '2026-11-30T02:04:28Z', name: 'Minor Updates - 11-29 & 11-30-2026', link: view(12), image: image('a')},
    {id: '2026-10-30T20:51:49Z', name: 'Halloween 2026 + Gameplay Update', link: view(10), image: image('b')},
    {id: '2026-05-22T19:00:00Z', name: '05-22-2026 Update', link: view(8)},
    {id: '2026-03-25T19:00:00Z', name: '03-25-2026 Update', link: forum},
    {id: 'unknown', name: 'Patch unknown'},
  ]);
  assert.ok(isSteamPost(view(12)) && !isSteamPost(forum));
});

test('A visual-only update is listed with the patch notes but never starts a patch', () => {
  const steam = id => `https://store.steampowered.com/news/app/1422450/view/${id}`;
  const base = '2026-11-30T02:04:28Z', holiday = '2026-12-10T20:23:21Z';
  const patchNotes = [
    // Even titled as an update, a listed visual update doesn't split the stats.
    {title: ' Holiday Greetings from NYC Update', pub_date: holiday, link: steam(3)},
    {title: 'Minor Update - 11-29-2026', pub_date: base, link: steam(1)},
  ];
  assert.deepEqual(rankedPatches(patchNotes).map(({id}) => id), [base]);
  assert.deepEqual(visualUpdateNotes(patchNotes), [{id: holiday, name: 'Holiday Greetings from NYC Update', link: steam(3)}]);

  const roster = [{id: 1, name: 'A'}];
  const previous = {patches: [{id: base, name: 'Minor Update - 11-29-2026'}], matches: [
    {id: '1', matchId: '1', accountId: 1, playedAt: '2026-12-10T21:00:00.000Z', patch: base},
  ]};
  const end = Date.parse('2026-12-11T00:00:00Z') / 1000;
  const merged = mergeRankedSnapshots(previous, [], {roster, patchNotes, start: end - 86400, end});
  assert.deepEqual(merged.patches.map(({id}) => id), [base]);
  assert.deepEqual(merged.matches.map(({id, patch}) => [id, patch]), [['1', base]]);

  // The Steam post is kept by link though its name has no "update", and only the visual update takes its thumbnail.
  const capsule = `${'e'.repeat(40)}.png`, title = `${'f'.repeat(40)}.png`;
  const posts = steamUpdatePosts({events: [{gid: '3', event_name: 'Holiday Greetings from NYC', clan_steamid: '103582791474686175',
    rtime32_start_time: Date.parse(holiday) / 1000, jsondata: JSON.stringify({localized_capsule_image: [capsule], localized_title_image: [title]}),
    // The post's own images become slides; repeats and images from other hosts are skipped.
    announcement_body: {body: `[img]{STEAM_CLAN_LOC_IMAGE}/45164767/${'1'.repeat(40)}.png[/img] Snow!
[img]{STEAM_CLAN_LOC_IMAGE}/45164767/${'2'.repeat(40)}.png[/img][img]{STEAM_CLAN_LOC_IMAGE}/45164767/${'1'.repeat(40)}.png[/img]
[img]https://example.com/x.png[/img]`}}]},
  [steam(3)]);
  assert.equal(posts.length, 1);
  // The 16:9 thumbnail, the wide banner (the post's title image) and the images in the post.
  const {image, banner, slides} = visualUpdatesWithPosts(visualUpdateNotes(patchNotes), posts)[0];
  const hosted = file => `https://clan.fastly.steamstatic.com/images/45164767/${file}`;
  assert.deepEqual([image, banner], [capsule, title].map(hosted));
  assert.deepEqual(slides, [`${'1'.repeat(40)}.png`, `${'2'.repeat(40)}.png`].map(hosted));
  assert.equal(steamUpdatePosts({events: [{gid: '3', event_name: 'Holiday Greetings from NYC', clan_steamid: '103582791474686175',
    rtime32_start_time: 0, jsondata: '{}'}]}).length, 0);
});

test('A tracked player takes the region of the latest event they played in', () => {
  const game = (startTime, region, accountIds) => ({startTime, event: {region}, players: accountIds.map(accountId => ({accountId}))});
  const regions = playerRegions([game(1, 'NA', [1, 2]), game(3, 'EU', [2]), game(2, undefined, [3]), game(4, 'EU', [4.5])]);
  assert.deepEqual([...regions].sort(), [[1, 'NA'], [2, 'EU']]);
});
