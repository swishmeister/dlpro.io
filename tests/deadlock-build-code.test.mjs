import assert from 'node:assert/strict';
import test from 'node:test';
import * as zlib from 'node:zlib';
import {makeDeadlockBuildCode} from '../lib/deadlock-build-code.ts';

// Decode the wire fields independently of the browser encoder.
function decode(bytes) {
  const fields = new Map();
  let cursor = 0;
  function varint() {
    let value = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = bytes[cursor++];
      assert.notEqual(byte, undefined);
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) return value <= 0xffffffffn ? Number(value) : Number(BigInt.asIntN(32, value));
    }
    throw new Error('Invalid varint');
  }

  while (cursor < bytes.length) {
    const tag = varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    let value;
    if (wire === 0) value = varint();
    else if (wire === 2) {
      const length = varint();
      value = bytes.subarray(cursor, cursor + length);
      cursor += length;
    } else if (wire === 5) {
      value = bytes.readFloatLE(cursor);
      cursor += 4;
    } else assert.fail(`Unexpected wire type ${wire}`);
    assert(cursor <= bytes.length);
    if (!fields.has(field)) fields.set(field, []);
    fields.get(field).push(value);
  }
  return fields;
}

const identity = {heroId: 67, heroName: 'Holliday', playerName: 'Víctor', matchId: '1234'};

test('A copied build includes local import metadata and keeps purchase order', () => {
  const first = {id: 3862866912, index: 0, time: 80, soldTime: 1800, flags: 0};
  const second = {id: 1342610602, index: 2, time: 80, soldTime: 720, flags: 1};
  const third = {id: 1235347618, index: 3, time: 600, soldTime: 1600, flags: 0};
  const repeat = {...first, index: 5, time: 400, soldTime: null};
  const last = {id: 395867183, index: 6, time: 1200};
  const before = Math.floor(Date.now() / 1000);
  const code = makeDeadlockBuildCode(identity, [last, second, repeat, third, first]);
  const frame = Buffer.from(code, 'base64');
  assert.equal(frame.readUInt32LE(0), 0xfd2fb528);
  const payload = zlib.zstdDecompressSync?.(frame) ?? frame.subarray(12);
  const build = decode(payload);
  assert.equal(frame[4], 0xa0);
  assert.equal(frame.readUInt32LE(5), payload.length);
  assert.equal(frame.readUIntLE(9, 3), (payload.length << 3) | 1);
  const buildId = build.get(1)[0];
  assert(buildId >= 0x40000000 && buildId <= 0x7fffffff);
  assert.equal(build.get(2)[0], identity.heroId);
  assert.equal(build.has(3), false);
  const timestamp = build.get(4)[0];
  assert(timestamp >= before && timestamp <= Math.floor(Date.now() / 1000));
  assert.equal(build.get(5)[0].toString(), 'DLPRO · Holliday · Víctor');
  assert.match(build.get(6)[0].toString(), /#1234/);
  assert.equal(build.get(7)[0], 0);
  assert.equal(build.get(8)[0], 1);

  const groups = decode(build.get(10)[0]).get(1).map(bytes => {
    const group = decode(bytes);
    return {
      name: group.get(2)[0].toString(),
      items: group.get(1).map(item => {
        const mod = decode(item);
        return [mod.get(1)[0], mod.get(4)?.[0]];
      }),
    };
  });
  assert.deepEqual(groups, [
    {name: 'Early Game', items: [[first.id, 99], [second.id, undefined]]},
    {name: 'Early Game (2)', items: [[first.id, undefined]]},
    {name: 'Mid Game', items: [[third.id, 100]]},
    {name: 'Late Game', items: [[last.id, undefined]]},
  ]);
  assert.equal(decode(build.get(10)[0]).has(2), false);
});

test('A build includes chronological ability unlocks and signed point spends', () => {
  const first = 1235098866;
  const second = 4179229681;
  const third = 2240607294;
  const items = [{id: 3862866912, index: 0, time: 80}];
  const steps = [
    {id: first, time: 600, index: 6, tier: 3},
    {id: first, time: 18, index: 0, tier: 0},
    {id: first, time: 74, index: 1, tier: 1},
    {id: second, time: 112, index: 4, tier: 1},
    {id: third, time: 112, index: 3, tier: 0},
    {id: second, time: 115, index: 5, tier: 1},
    {id: third, time: 140, index: 5, tier: null},
  ];
  const frame = Buffer.from(makeDeadlockBuildCode(identity, items, steps), 'base64');
  const build = decode(zlib.zstdDecompressSync?.(frame) ?? frame.subarray(12));
  const details = decode(build.get(10)[0]);
  const order = decode(details.get(2)[0]).get(1).map(bytes => {
    const change = decode(bytes);
    const delta = change.get(3)[0];
    // The game writes negative int32 with a ten-byte, sign-extended varint.
    assert.deepEqual([...bytes.subarray(-11)], [0x18, 256 + delta, ...Array(8).fill(0xff), 0x01]);
    return [change.get(1)[0], change.get(2)[0], delta];
  });
  assert.deepEqual(order, [
    [first, 2, -1],
    [first, 1, -1],
    [third, 2, -1],
    [second, 2, -1],
    [second, 1, -1],
    [first, 1, -2],
    [first, 1, -5],
  ]);
});

test('Build codes require a recorded hero and purchase', () => {
  assert.throws(() => makeDeadlockBuildCode(identity, []), /no recorded purchases/);
  assert.throws(() => makeDeadlockBuildCode({...identity, heroId: 0}, []), /no recorded hero/);
});

test('Imbued items export their imbue target ability', () => {
  // Apollo's Flawless Advance (147493976) imbued into item 754480263, from a recorded match.
  const imbued = {id: 754480263, index: 0, time: 300, imbue: 147493976};
  const plain = {id: 1235347618, index: 1, time: 420, imbue: null};
  const code = makeDeadlockBuildCode({...identity, heroId: 77, heroName: 'Apollo'}, [imbued, plain]);
  const frame = Buffer.from(code, 'base64');
  const payload = zlib.zstdDecompressSync?.(frame) ?? frame.subarray(12);
  const details = decode(decode(payload).get(10)[0]);
  const mods = details.get(1).flatMap(category => decode(category).get(1)).map(decode);
  const entry = id => mods.find(mod => mod.get(1)[0] === id);
  // CMsgHeroBuild.BuildModEntry.imbue_target_ability_id = 5
  assert.deepEqual(entry(754480263).get(5), [147493976]);
  assert.equal(entry(1235347618).get(5), undefined);
});
