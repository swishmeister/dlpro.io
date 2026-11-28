import {wasSold} from './item-timeline.mjs';

export type BuildIdentity = {heroId: number; heroName: string; playerName: string; matchId: string};
/** imbue: the hero ability the item is imbued to (exported as the build's imbue target). */
export type BuildPurchase = {id: number; index: number; time: number; soldTime?: number | null; flags?: number; imbue?: number | null};
export type BuildAbilityStep = {id: number; time: number; tier: number | null; index?: number};
export type BuildHistory = {items: readonly BuildPurchase[]; steps?: readonly BuildAbilityStep[]};

const phases = [
  {name: 'Early Game', until: 10 * 60},
  {name: 'Mid Game', until: 20 * 60},
  {name: 'Late Game', until: Infinity},
];
const utf8 = new TextEncoder();
const isGameId = (id: number) => Number.isInteger(id) && id > 0 && id <= 0xffffffff;
const tierCosts = [1, 1, 2, 5];

function localBuildId({matchId, heroId, playerName}: BuildIdentity) {
  let hash = 0x811c9dc5;
  for (const byte of utf8.encode(`${matchId}:${heroId}:${playerName}`)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return 0x40000000 | (hash & 0x3fffffff);
}

function varint(value: number) {
  const bytes: number[] = [];
  while (value >= 128) {
    bytes.push((value & 127) | 128);
    value >>>= 7;
  }
  bytes.push(value);
  return bytes;
}

const uint = (field: number, value: number) => [field << 3, ...varint(value)];
const message = (field: number, bytes: number[] | Uint8Array) => [(field << 3) | 2, ...varint(bytes.length), ...bytes];
const string = (field: number, value: string) => message(field, utf8.encode(value));

function int32(field: number, value: number) {
  if (value >= 0) return uint(field, value);
  // Protobuf int32 sign-extends negative values to a ten-byte varint.
  const bytes = varint(value >>> 0);
  bytes[4] |= 0xf0;
  return [field << 3, ...bytes, 0xff, 0xff, 0xff, 0xff, 0x01];
}

function float(field: number, value: number) {
  const bytes = new DataView(new ArrayBuffer(4));
  bytes.setFloat32(0, value, true);
  return [(field << 3) | 5, ...new Uint8Array(bytes.buffer)];
}

function encodeCategory(name: string, purchases: BuildPurchase[], sellPriorities: Map<BuildPurchase, number>) {
  const mods = purchases.flatMap(item => {
    const priority = sellPriorities.get(item);
    // CMsgHeroBuild.BuildModEntry: ability_id = 1, sell_priority = 4, imbue_target_ability_id = 5.
    const imbue = item.imbue && isGameId(item.imbue) ? uint(5, item.imbue) : [];
    return message(1, [...uint(1, item.id), ...(priority ? uint(4, priority) : []), ...imbue]);
  });
  const height = 163 + 120 * (Math.ceil(purchases.length / 6) - 1);
  return message(1, [...mods, ...string(2, name), ...float(4, 504), ...float(5, height)]);
}

function encodeAbilityOrder(steps: readonly BuildAbilityStep[]) {
  const ordered = [...steps].sort((a, b) => a.time - b.time || (a.index ?? 0) - (b.index ?? 0));
  const lastTier = new Map<number, number>();
  const changes: number[] = [];
  for (const {id, time, tier} of ordered) {
    if (!isGameId(id) || !Number.isFinite(time) || tier === null || tierCosts[tier] === undefined) continue;
    const previous = lastTier.get(id) ?? -1;
    if (tier <= previous) continue;

    // Missing events have no reliable time. Add only the prerequisites before the recorded tier.
    for (let next = previous + 1; next <= tier; next++) {
      const currency = next === 0 ? 2 : 1; // Ability unlocks and ability points, respectively.
      changes.push(...message(1, [...uint(1, id), ...uint(2, currency), ...int32(3, -tierCosts[next])]));
    }
    lastTier.set(id, tier);
  }
  return changes.length ? message(2, changes) : [];
}

function zstdBase64(payload: number[]) {
  // A single-segment Zstandard frame with one raw block (RFC 8878).
  // The build schema's 16,000-byte limit fits within one block.
  const frame = new Uint8Array(12 + payload.length);
  frame.set([0x28, 0xb5, 0x2f, 0xfd, 0xa0]);
  const header = new DataView(frame.buffer);
  header.setUint32(5, payload.length, true);
  const block = (payload.length << 3) | 1;
  header.setUint16(9, block & 0xffff, true);
  frame[11] = block >>> 16;
  frame.set(payload, 12);
  return btoa(String.fromCharCode(...frame));
}

export function makeDeadlockBuildCode(identity: BuildIdentity, items: readonly BuildPurchase[], steps: readonly BuildAbilityStep[] = []) {
  if (!isGameId(identity.heroId)) throw new Error('This match has no recorded hero ID.');

  const purchases = items.filter(item => isGameId(item.id) && Number.isFinite(item.time))
    .sort((a, b) => a.time - b.time || a.index - b.index);
  if (!purchases.length) throw new Error('This build has no recorded purchases.');

  const sales = purchases.filter(wasSold).sort((a, b) => a.soldTime! - b.soldTime! || a.index - b.index);
  const sellPriorities = new Map(sales.map((item, index) => [item, Math.max(1, 100 - index)]));
  const categories: number[] = [];
  let index = 0;
  for (const {name, until} of phases) {
    let groupNumber = 1;
    let group: BuildPurchase[] = [];
    while (index < purchases.length && purchases[index].time < until) {
      const item = purchases[index++];
      // A repeated purchase needs a new category to keep its position in Quick Buy.
      if (group.some(entry => entry.id === item.id)) {
        categories.push(...encodeCategory(groupNumber === 1 ? name : `${name} (${groupNumber})`, group, sellPriorities));
        groupNumber++;
        group = [];
      }
      group.push(item);
    }
    if (group.length) categories.push(...encodeCategory(groupNumber === 1 ? name : `${name} (${groupNumber})`, group, sellPriorities));
  }

  // CMsgHeroBuild and its nested Details_V0 in citadel_gcmessages_common.proto.
  // Match the metadata shape of an unpublished clipboard export. The local ID
  // is generated from the match and has no associated author or public build.
  const name = [...`DLPRO · ${identity.heroName} · ${identity.playerName}`.replace(/\s+/g, ' ').trim()].slice(0, 64).join('');
  const payload = [
    ...uint(1, localBuildId(identity)),
    ...uint(2, identity.heroId),
    ...uint(4, Math.floor(Date.now() / 1000)),
    ...string(5, name),
    ...string(6, `From Deadlock match #${identity.matchId} on DLPRO. Items follow purchase order.`),
    ...uint(7, 0),
    ...uint(8, 1),
    ...message(10, [...categories, ...encodeAbilityOrder(steps)]),
  ];
  if (payload.length > 16_000) throw new Error('This build is too large for Deadlock’s build editor.');
  return zstdBase64(payload);
}
