import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {bracketResult, exactBracketMap, reconcileScrims} from '../lib/competitive-classification.mjs';
import {createTeamIdentity} from '../lib/team-identity.mjs';
import {isApacEvent, liquipediaTournamentTitle, prizePoolTier, tournamentIndex, wikiTournament} from '../lib/pro-collection.mjs';

test('the tournament index includes events ending on or after the patch date', () => {
  const row = (path, date) => `<tr><td>Icon</td><td><a href="/deadlock/${path}">Event</a></td><td>${date}</td></tr>`;
  assert.deepEqual(tournamentIndex([
    row('Early_Event', 'Sep 27, 2026'),
    row('Cross_Month', 'Sep 27–Oct 02, 2026'),
    row('Tournament/1', 'Nov 10–15, 2026'),
  ].join('')), ['Cross Month', 'Tournament/1']);
});

test('brackets parse group-stage maps and distinguish missing IDs from unplayed maps', () => {
  const page = (title, content) => ({title, revisions: [{revid: 123, slots: {main: {content}}}]});
  const event = page('Example Cup', '{{Infobox league|name=Example Cup|sdate=2026-11-10|country=Europe|type=Online|prizepoolusd=1100}}\n[[Example_Cup/Group_Stage|Group stage]]');
  const stage = page('Example Cup/Group Stage', `
{{Matchlist|title=Day 1
|M1={{Match|bestof=2|opponent1={{TeamOpponent|A|substitutes={{Persons|X}}}}|opponent2={{TeamOpponent|B}}
|date=2026-11-11 12:30 {{Abbr/CET}}
|map1={{Map|winner=2|matchid=150|team2side=amber|length=30:03}}
|map2={{Map|winner=1|matchid=}}
|map3={{Map|winner=skip}}
|map4={{Map|matchid=151}}
}}
}}
`);
  assert.deepEqual(wikiTournament(event).stages, ['Example Cup/Group Stage']);
  const {games, missingIds, series, prize, tournamentTitle} = wikiTournament(stage, event);
  assert.deepEqual(prize, {prizePoolUsd: 1100, format: 'online'});
  assert.equal(tournamentTitle, 'Example Cup');
  assert.equal(liquipediaTournamentTitle(series[0].sourceUrl), tournamentTitle);
  assert.equal(missingIds, 1);
  assert.equal(games.length, 1);
  assert.deepEqual(games[0].teams, ['A', 'B']);
  assert.equal(games[0].stage, 'Group Stage');
  assert.equal(games[0].region, 'EU');
  assert.equal(games[0].bestOf, 2);
  assert.equal(series[0].games.length, 2);
  assert.deepEqual(series[0].reservedIds, ['150', '151']);
  assert.equal(series[0].games[1].listedId, undefined);
  assert.equal(series[0].scheduledAt, Date.parse('2026-11-11T11:30:00Z') / 1000);
});

test('the prize import reads USD values and ignores the published tier field', () => {
  const page = (fields) => ({title: 'Example', revisions: [{slots: {main: {
    content: `{{Infobox league|sdate=2026-11-10|${fields}}}`,
  }}}]});
  const converted = wikiTournament(page('type=Online|prizepool=133000|localcurrency=₽|prizepoolusd=1,632.36|liquipediatier=A'));
  assert.deepEqual(converted.prize, {prizePoolUsd: 1632.36, format: 'online'});
  assert.equal(prizePoolTier(converted.prize.prizePoolUsd, converted.prize.format), 'B');
  assert.equal(wikiTournament(page('prizepool=133000|localcurrency=₽')).prize, undefined);
  assert.equal(wikiTournament(page('prizepool=$300|localcurrency=USD')).prize.prizePoolUsd, 300);
  assert.equal(liquipediaTournamentTitle('https://www.deadfrag.com/events/example'), undefined);
});

test('tier thresholds are inclusive and only offline events qualify for S-tier', () => {
  for (const [prize, tier] of [[99, undefined], [100, 'D'], [299, 'D'], [300, 'C'],
    [999, 'C'], [1000, 'B'], [4999, 'B'], [5000, 'A'], [10000, 'A']]) {
    assert.equal(prizePoolTier(prize, 'online'), tier);
  }
  assert.equal(prizePoolTier(9999, 'offline'), 'A');
  assert.equal(prizePoolTier(10000, 'offline'), 'S');
  assert.equal(prizePoolTier(10000, 'hybrid'), 'A');
  assert.equal(prizePoolTier(undefined, 'offline'), undefined);
});

test('a reported tournament ID always wins over the private-lobby classification', () => {
  const match = id => ({id, startTime: 1, sides: []});
  const game = {game: 1, winner: 1, listedId: '110', matchId: '115', verified: false};
  const bracket = {teams: ['A', 'B'], bestOf: 1, scheduled: '2026-11-23', games: [game], reservedIds: ['121']};
  assert.deepEqual(reconcileScrims(['110', '115', '120', '121'].map(match), [bracket], ['120']), {scrims: [], review: []});
});

test('unresolved brackets hold plausible private lobbies and release unrelated scrims', () => {
  const scheduledAt = Date.parse('2026-11-24T00:30:00Z') / 1000;
  const map = {game: 3, winner: 2, duration: 2795, picks: [[1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12]], sides: [0, 1]};
  const bracket = {teams: ['AIMERZ+', 'NTMR'], bestOf: 3, scheduledAt, games: [map]};
  const match = {id: '142790409', startTime: scheduledAt + 2 * 3600, duration: 2795, winner: 1,
    sides: bracket.teams.map((name, index) => ({name, heroes: map.picks[index].map(id => ({id}))}))};
  const other = {...match, id: '123', startTime: scheduledAt - 2 * 3600};
  const wrongWinner = {...match, winner: 0};
  const wrongDraft = {...match, sides: [match.sides[0], {...match.sides[1], heroes: map.picks[0].map(id => ({id}))}]};
  assert.equal(exactBracketMap(match, bracket, map), true);
  for (const candidate of [other, wrongWinner, wrongDraft]) assert.equal(exactBracketMap(candidate, bracket, map), false);
  assert.deepEqual(reconcileScrims([match, other], [bracket], []), {scrims: [other], review: [match]});
  const verified = {...bracket, games: [
    {game: 1, winner: 1, matchId: '201', verified: true},
    {game: 2, winner: 2, matchId: '202', verified: true},
    {...map, matchId: match.id, verified: true},
  ]};
  assert.deepEqual(bracketResult(verified), {wins: [1, 2], finished: true});
  assert.deepEqual(reconcileScrims([match, other], [verified], []), {scrims: [other], review: []});
});

test('the recovered NA and EU qualifiers are official in the archive and absent from scrim feeds', () => {
  const stored = file => JSON.parse(readFileSync(new URL(`../lib/data/${file}.json`, import.meta.url)));
  const official = stored('registry');
  const scrims = stored('scrims').matches;
  const profiles = stored('competitive-games');
  for (const id of ['142790409', '142592828', '142617065']) {
    assert.ok(official.some(game => game.id === id));
    assert.ok(!scrims.some(match => match.id === id));
    assert.ok(!profiles.some(match => match.id === id && match.kind === 'scrim'));
  }
  const finalMap = official.find(game => game.id === '142790409');
  const qualifier = official.filter(game => game.series.id === finalMap.series.id).sort((a,b) => a.game-b.game);
  assert.deepEqual(qualifier.map(game => game.winnerName), ['AIMERZ+', 'NTMR', 'NTMR']);
});

test('the current AIMERZ+ name and profile resolve from the retired Pulsar branding', () => {
  const directory = JSON.parse(readFileSync(new URL('../lib/data/team-directory.json', import.meta.url)));
  const identity = createTeamIdentity(directory);
  assert.equal(identity.name('Pulsar Esports'), 'AIMERZ+');
  assert.equal(identity.slug('pulsar-esports'), 'aimerz');
  assert.equal(identity.slug('AIMERZ+'), 'aimerz');
});

test('the pro feed excludes APAC and includes both New Legacy qualifier maps', () => {
  const read = name => JSON.parse(readFileSync(new URL(`../lib/data/${name}.json`, import.meta.url)));
  assert.equal(isApacEvent({name: 'APAC Pro League', region: 'International'}), true);
  assert.equal(isApacEvent({title: 'Deadlock Night Shift/66/NA'}), false);
  const events = read('events');
  assert.ok(events.every(game => !isApacEvent(game.event)));
  assert.ok(read('official-brackets').every(bracket => !isApacEvent(bracket)));
  const maps = events.filter(game => ['111682026', '111701120'].includes(game.id));
  assert.equal(maps.length, 2);
  assert.ok(maps.every(game => game.event.winnerName === 'New Legacy' && game.players.length === 12));
  const bracket = read('official-brackets').find(series => series.games.some(game => game.matchId === '111701120'));
  assert.equal(bracket.stage, 'Qualifier');
  assert.ok(bracket.games.every(game => game.verified));
});
