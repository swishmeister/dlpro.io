import assert from 'node:assert/strict';
import test from 'node:test';
import {tierThreeOrder} from '../lib/deadlock.mjs';

const abilities = [1, 2, 3, 4].map(slot => ({id: slot * 10, slot, name: `Ability ${slot}`, image: `/a${slot}.webp`}));
const event = (id, tier, time, index) => ({id, tier, time, index});

test('tierThreeOrder lists each ability once, in the order it reached tier 3', () => {
  const player = {abilities, abilityEvents: [
    event(20, 3, 900, 7), event(10, 2, 300, 2), event(10, 3, 600, 4), event(40, 3, 600, 3),
    event(20, 3, 1000, 9), // a second tier 3 event for the same ability is ignored
    event(30, 2, 700, 5),
  ]};
  assert.deepEqual(tierThreeOrder(player).map(({slot, time, tier}) => [slot, time, tier]), [[4, 600, 3], [1, 600, 3], [2, 900, 3]]);
  assert.deepEqual(tierThreeOrder(player)[0], {...abilities[3], index: 3, time: 600, tier: 3});
});

test('tierThreeOrder skips unknown abilities and copes with missing events', () => {
  assert.deepEqual(tierThreeOrder({abilities, abilityEvents: [event(99, 3, 100, 0)]}), []);
  assert.deepEqual(tierThreeOrder({}), []);
});
