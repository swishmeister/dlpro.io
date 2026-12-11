import assert from 'node:assert/strict';
import test from 'node:test';
import {competitiveFiles} from '../lib/competitive-static.mjs';

const player = (slot, accountId, heroId, build) => ({slot, accountId, heroId, name: `p${slot}`, ...(build ? {build} : {})});

test('competitive builds are split out by account and hero, and the server copy keeps none', () => {
  const events = [{id: 'e1', players: [player(0, 11, 1), player(1, 12, 2)]}];
  const games = [
    // Already in the event archive: its builds come from archiveBuilds, not this copy.
    {id: 'e1', kind: 'pro', players: [player(0, 11, 1, {items: ['stale']})]},
    {id: 's1', kind: 'scrim', players: [player(0, 11, 2, {items: ['scrim']}), player(1, 0, 3, {items: ['anonymous']})]},
  ];
  const archiveBuilds = {e1: {0: {items: ['archived']}}};
  const files = competitiveFiles({events, games, archiveBuilds});
  const read = name => JSON.parse(files.static.find(file => file.name === name).body);

  assert.deepEqual(read('builds/account-11.json'), {'e1-0': {items: ['archived']}, 's1-0': {items: ['scrim']}});
  assert.deepEqual(read('builds/hero-2.json'), {'s1-0': {items: ['scrim']}});
  // An anonymous player has no account file, but their hero keeps the build.
  assert.deepEqual(read('builds/hero-3.json'), {'s1-1': {items: ['anonymous']}});
  assert.equal(files.static.some(file => file.name === 'builds/account-0.json'), false);
  // Account 12's archived game has no saved build, so it gets no file.
  assert.equal(files.static.some(file => file.name === 'builds/account-12.json'), false);

  const server = JSON.parse(files.server[0].body);
  assert.equal(server.length, 2);
  assert.ok(server.every(game => game.players.every(entry => !('build' in entry))));
});
