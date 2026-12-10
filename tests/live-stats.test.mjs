import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import {accountId, assignSides, formatClock, gameClock, itemIds, playerQuery, sseParser, teamTotals} from '../lib/live-stats.mjs';

const steam = id => String(76561197960265728n + BigInt(id));

test('accountId turns 64-bit Steam IDs into account IDs', () => {
  assert.equal(accountId(steam(35515254)), 35515254);
  assert.equal(accountId(35515254), 35515254);
  assert.equal(accountId(null), null);
});

test('gameClock counts from the game start and leaves out pauses', () => {
  const rules = {start: 100, pausedTicks: 64 * 30};
  assert.equal(gameClock(64 * 400, rules), 400 - 30 - 100);
  assert.equal(gameClock(64 * 50, rules), null, 'before the start');
  assert.equal(gameClock(64 * 400, null), null);
  assert.equal(formatClock(1215.7), '20:15');
  assert.equal(formatClock(null), '–');
});

test('assignSides matches teams by roster, then by name tag', () => {
  const players = [
    {team: 2, steamId: steam(1), name: 'Sniper'}, {team: 2, steamId: steam(2), name: 'NTMR Bacas'},
    {team: 3, steamId: steam(3), name: 'YFP Lefaa'}, {team: 3, steamId: steam(4), name: 'rocaine'},
  ];
  const ntmr = {name: 'NTMR', accounts: [1], tags: ['NTMR']};
  const yfp = {name: 'YFP', accounts: [], tags: ['YFP']};
  assert.deepEqual(assignSides(players, [ntmr, yfp]), {2: 0, 3: 1});
  assert.deepEqual(assignSides(players, [yfp, ntmr]), {2: 1, 3: 0});
  const strangers = {name: 'Other', accounts: [], tags: ['Other']};
  assert.deepEqual(assignSides(players, [strangers, {...strangers}]), {2: null, 3: null}, 'no way to tell');
});

test('teamTotals sums one side', () => {
  const players = [{team: 2, kills: 3, deaths: 1, souls: 1000, damage: 50, objective: 0}, {team: 2, kills: 1, deaths: 2, souls: 500, damage: 10, objective: 5},
    {team: 3, kills: 9, deaths: 0, souls: 9000, damage: 1, objective: 1}];
  assert.deepEqual(teamTotals(players, 2), {kills: 4, deaths: 3, souls: 1500, damage: 60, objective: 5, players: 2});
});

test('sseParser handles events split across chunks', () => {
  const events = [];
  const feed = sseParser((event, data) => events.push([event, data]));
  feed('event: status\ndata: {"message":"wait"}\n\nda');
  feed('ta: {"tick":1}\n\r\nevent: end\ndata: {}\n\n');
  assert.deepEqual(events, [['status', '{"message":"wait"}'], ['message', '{"tick":1}'], ['end', '{}']]);
});

test('playerQuery quotes the case-sensitive column names', () => {
  assert.match(playerQuery, /"m_PlayerDataGlobal__m_iGoldNetWorth" AS "souls"/);
  assert.match(playerQuery, /FROM CCitadelPlayerController WHERE "m_PlayerDataGlobal__m_nHeroID" > 0/);
});

test('the preview plays a whole game, pausing once, and names a winner', async () => {
  const {startPreview, previewSpeed, pauseSeconds} = await import('../lib/live-preview.mjs');
  mock.timers.enable({apis: ['setInterval']});
  try {
    const updates = [];
    let ended = false;
    const teams = [
      {name: 'NTMR', players: [{name: 'Sniper', accountId: 1234}]},
      {name: 'YFP', players: []},
    ];
    const items = [800, 800, 800, 1600, 1600, 1600, 3200, 3200, 3200, 6400, 6400, 6400].map((cost, at) => ({id: 100 + at, cost}));
    startPreview({seed: 'x', teams, items, heroIds: [1, 2, 3, 4, 6, 7, 8, 10, 11, 12, 13, 14, 15], onUpdate: (players, rules) => updates.push({players, rules}), onEnd: () => { ended = true; }});
    mock.timers.tick(1000 * (30 * 60 / previewSpeed + pauseSeconds + 10));
    assert.ok(ended);
    const {players, rules} = updates.at(-1);
    assert.equal(players.length, 12);
    assert.ok([2, 3].includes(rules.winner));
    assert.equal(Math.round(gameClock(rules.tick, rules)), 30 * 60);
    assert.ok(updates.some(update => update.rules.paused));
    assert.ok(players.some(player => player.name === 'Sniper' && accountId(player.steamId) === 1234));
    assert.deepEqual(assignSides(players, teams.map(team => ({name: team.name, accounts: team.players.map(p => p.accountId), tags: [team.name]}))),
      players.find(player => player.name === 'Sniper').team === 2 ? {2: 0, 3: 1} : {2: 1, 3: 0});
    assert.ok(players.every(player => player.souls > 10000 && player.level > 1));
    // Everyone ends with a build, bought from the pool, each item once.
    assert.ok(players.every(player => player.upgrades.length >= 6 && new Set(player.upgrades).size === player.upgrades.length));
    assert.ok(players.every(player => player.upgrades.some(id => id >= 109)));
  } finally {
    mock.timers.reset();
  }
});

test('itemIds reads the broadcast item list: 8 hex bytes, little-endian', () => {
  assert.deepEqual(itemIds(['e0ab3ee600000000', 'a2e8a14900000000']), [3862866912, 1235347618]);
  assert.deepEqual(itemIds([7, 0, 'not hex', null]), [7]);
  assert.deepEqual(itemIds(null), []);
});
