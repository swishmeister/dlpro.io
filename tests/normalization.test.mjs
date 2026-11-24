import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {normalizeMatch,inventoryAt} from '../lib/deadlock.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));const catalog=read('../lib/data/catalog.json');
for(const id of ['66466563','66484528'])test(`All 12 damage totals reconcile for archived match ${id}`,()=>{const m=normalizeMatch(read(`../lib/data/${id}.json`),catalog);assert.equal(m.players.length,12);for(const p of m.players){assert.equal(p.sourceTotal,p.damage,`slot ${p.slot}`);assert.ok(p.damageSources.every(s=>!['Bullet','Ability','Melee','Misc'].includes(s.key)));assert.equal(p.damageTimeline.at(-1).value,p.damage)}});
test('Inventory respects purchase, sale and ability separation',()=>{const p={purchases:[{type:'upgrade',time:10,soldTime:30,id:1},{type:'ability',time:0,id:2},{type:'upgrade',time:40,id:3}]};assert.deepEqual(inventoryAt(p,9),[]);assert.deepEqual(inventoryAt(p,10).map(i=>i.id),[1]);assert.deepEqual(inventoryAt(p,30),[]);assert.deepEqual(inventoryAt(p,40).map(i=>i.id),[3])});
test('Missing stats and matrix stay unavailable',()=>{const m=normalizeMatch({match_info:{match_id:1,duration_s:10,players:[{account_id:1,player_slot:1,hero_id:1,team:0}]}},catalog);assert.equal(m.players[0].damage,null);assert.equal(m.players[0].sourceTotal,null);assert.deepEqual(m.players[0].damageTimeline,[])});
test('Aborted games do not show victory',()=>{const m=normalizeMatch({match_info:{match_id:1,duration_s:10,match_outcome:1,winning_team:0,players:[{account_id:1,player_slot:1,hero_id:1,team:0}]}},catalog);assert.equal(m.winner,null)});
const registry=read('../lib/data/registry.json');
const validatedFixtures = new Set([
  '140025286', '139999621', '139972372', '139939172', '139909077', '139878037', '139846567',
  '135900348', '135874317', '135842221', '135801973', '135772053', '135739176', '135703465',
]);
for (const event of registry) test(`Archived matches preserve recorded samples: ${event.id}`, () => {
  const match = normalizeMatch(read(`../lib/data/raw/${event.id}.json`), catalog, [], event);
  assert.equal(match.players.length, 12);
  for (const player of match.players) {
    const scoreByTime = new Map(player.damageTimeline.map(({time, value}) => [time, value]));
    const shared = player.damageSourceTimeline.filter(({time}) => scoreByTime.has(time));
    const verified = player.damageSources.length > 0 && shared.length > 0 &&
      shared.every(({time, total}) => total === scoreByTime.get(time));
    assert.equal(player.timelineVerified, verified, `slot ${player.slot}`);
    if (validatedFixtures.has(event.id)) {
      assert.equal(verified, true);
      assert.equal(player.sourceTotal, player.damage);
    }
    for (const sample of player.soulSourceTimeline) {
      assert.equal(sample.total, sample.values.reduce((a, b) => a + b, 0));
      assert.ok(sample.values.every(value => Number.isFinite(value) && value >= 0));
    }
    assert.ok(player.abilityEvents.every(event => event.tier === null || [0, 1, 2, 3].includes(event.tier)));
  }
});
test('Current item assets prefer shop images over legacy inventory art',()=>{const raw={match_info:{match_id:1,duration_s:10,players:[{account_id:1,player_slot:1,hero_id:1,team:0,items:[{item_id:1,game_time_s:1}]}]}};const c={heroes:{1:{name:'Test'}},items:{1:{type:'upgrade',name:'Test item',shop_image_webp:'new.webp',image_webp:'legacy.webp'}}};assert.equal(normalizeMatch(raw,c).players[0].purchases[0].image,'new.webp')});
test('Damage arrays align from end and exclude omitted opening zeros',async()=>{const {alignDamageSamples}=await import('../lib/deadlock.mjs');assert.deepEqual(alignDamageSamples([10,25],4),[0,0,10,25]);assert.throws(()=>alignDamageSamples([1,2,3],2))});
test('Date grouping keeps NA and EU in their event and orders newest first',async()=>{const {groupMatches}=await import('../lib/deadlock.mjs');const sample=[{id:'1',startTime:10,event:{name:'Night Shift #64',date:'2026-11-11'}},{id:'2',startTime:20,event:{name:'Night Shift #65',date:'2026-11-18'}},{id:'3',startTime:30,event:{name:'Night Shift #65',date:'2026-11-18'}}];const g=groupMatches(sample);assert.equal(g.length,2);assert.equal(g[0].name,'Night Shift #65');assert.deepEqual(g[0].matches.map(m=>m.id),['3','2'])});
