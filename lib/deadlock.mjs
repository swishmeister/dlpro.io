// Schema v2. Preserve raw fixtures so every transformation can be reprocessed.
export const SCHEMA_VERSION=2;
const AGGREGATES=new Set(['Bullet','Ability','Melee','Misc']);
const SOUL_NAMES={1:'Hero kills',2:'Lane troopers',3:'Neutral camps',4:'Objectives',5:'Treasure',6:'Assists',7:'Denies',8:'Team bonus',9:'Assassinate',10:'Trophy Collector',11:'Cultist Sacrifice',12:'Breakables',13:'Goose Egg'};
export function alignDamageSamples(values,count){
 if(!Array.isArray(values)||values.length>count)throw new Error('Invalid damage sample array.');
 // Valve omits leading zero samples. Values are cumulative, not interval deltas.
 return [...Array(count-values.length).fill(0),...values];
}
export function getTopObjectiveDamage(values) {
  if (values.length !== 12 || !values.every(value => Number.isFinite(value) && value >= 0)) return null;
  return Math.max(...values);
}
export function normalizeMatch(raw,catalog,profiles=[],event={}){
 const m=raw?.match_info;if(!m||!Array.isArray(m.players)||!m.players.length||!Number.isFinite(m.duration_s))throw new Error('The provider did not return usable match metadata.');
 const matrix=m.damage_matrix,byClass=Object.fromEntries(Object.values(catalog.items).map(i=>[i.class_name,i]));
 const profileMap=Object.fromEntries(profiles.map(p=>[p.account_id,p.personaname]));
 const label=name=>byClass[name]?.name||(name.includes('weapon_')?(name.endsWith('_crit')?'Weapon · critical hits':'Weapon · body hits'):name.includes('melee')?'Melee':name.replace(/^(citadel_)?(ability|upgrade)_/,'').replace(/_/g,' '));
 const imageFor=i=>i ? (i.local_image || (i.type==='upgrade' ? (i.shop_image_webp||i.shop_image||i.image_webp||i.image) : (i.image_webp||i.image)) || '') : '';
 return {schemaVersion:SCHEMA_VERSION,id:String(m.match_id),duration:m.duration_s,startTime:m.start_time,winner:m.match_outcome===0?m.winning_team:null,outcome:m.match_outcome,fetchedAt:new Date().toISOString(),source:'Deadlock API',event:{name:'Unassigned match',region:'Unassigned',stage:'Imported',...event},players:m.players.map(p=>{
  const hero=catalog.heroes[p.hero_id]||{name:`Hero ${p.hero_id}`,image:'',abilities:[]};
  const enemies=new Set(m.players.filter(q=>q.team!==p.team).map(q=>q.player_slot));
  const stats=[...(p.stats||[])].sort((a,b)=>a.time_stamp_s-b.time_stamp_s),final=stats.at(-1)||{};
  const dealer=matrix?.damage_dealers?.find(d=>d.dealer_player_slot===p.player_slot);
  const times=matrix?.sample_time_s||[];
  const damageSources=(dealer?.damage_sources||[]).flatMap(s=>{
   const idx=s.source_details_index,name=matrix.source_details?.source_name?.[idx];
   if(matrix.source_details?.stat_type?.[idx]!==0||!name||AGGREGATES.has(name))return [];
   const samples=Array(times.length).fill(0);
   for(const t of s.damage_to_players||[]){if(!enemies.has(t.target_player_slot))continue;alignDamageSamples(t.damage||[],times.length).forEach((v,j)=>samples[j]+=v);}
   const damage=samples.at(-1)||0;if(!damage)return [];
   return [{key:name,name:label(name),damage,kind:name.includes('weapon_')?'Weapon':name.startsWith('upgrade_')?'Item':name.includes('melee')?'Melee':'Ability',image:imageFor(byClass[name]),samples}];
  }).sort((a,b)=>b.damage-a.damage);
  const damageSourceTimeline=times.map((time,j)=>({time,total:damageSources.reduce((n,s)=>n+s.samples[j],0),values:damageSources.map(s=>s.samples[j])}));
  const sharedChecks=stats.filter(s=>times.includes(s.time_stamp_s)&&typeof s.player_damage==='number');
  const timelineVerified=damageSources.length>0&&sharedChecks.length>0&&sharedChecks.every(s=>damageSourceTimeline[times.indexOf(s.time_stamp_s)].total===s.player_damage);
  const soulStats=stats.filter(s=>Array.isArray(s.gold_sources)&&s.gold_sources.length);
  const soulIds=[...new Set(soulStats.flatMap(s=>s.gold_sources.map(g=>g.source)))].filter(id=>soulStats.some(s=>s.gold_sources.some(g=>g.source===id&&(g.gold||0)+(g.gold_orbs||0)>0)));
  const soulSources=soulIds.map(id=>({key:String(id),name:SOUL_NAMES[id]||`Source ${id}`,kind:'Souls'}));
  const soulSourceTimeline=soulStats.map(s=>{const values=soulIds.map(id=>{const g=s.gold_sources.find(g=>g.source===id);return g?(g.gold||0)+(g.gold_orbs||0):0});return {time:s.time_stamp_s,total:values.reduce((a,b)=>a+b,0),values}});
  const purchases=(p.items||[]).map((x,index)=>{const i=catalog.items[x.item_id];return {id:x.item_id,index,time:x.game_time_s,soldTime:x.sold_time_s||null,name:i?.name||`Unknown item ${x.item_id}`,type:i?.type||'unknown',slot:i?.item_slot_type||'unknown',image:imageFor(i),upgradeId:x.upgrade_id,upgradeInfo:x.upgrade_info??null,flags:x.flags,imbue:x.imbued_ability_id||null}}).sort((a,b)=>a.time-b.time||a.index-b.index);
  const abilities=(hero.abilities||[]).map((id,i)=>({id,slot:i+1,name:catalog.items[id]?.name||`Ability ${i+1}`,image:imageFor(catalog.items[id])}));
  const abilityEvents=purchases.filter(i=>abilities.some(a=>a.id===i.id)).map(i=>{const packed=i.upgradeInfo==null?null:(i.upgradeInfo>>>16)&65535;const tier=({1:0,3:1,7:2,15:3})[packed];return {...i,tier:tier??(i.upgradeId===0?0:null)}});
  const mvp = Object.hasOwn(p, 'mvp_rank') ? p.mvp_rank === 1 : undefined;
  return {mvp,accountId:p.account_id,steamId:(76561197960265728n+BigInt(p.account_id||0)).toString(),slot:p.player_slot,team:p.team,name:profileMap[p.account_id]||`Player ${p.account_id}`,heroId:p.hero_id,hero:hero.name,image:hero.image,kills:p.kills??final.kills??null,deaths:p.deaths??final.deaths??null,assists:p.assists??final.assists??null,netWorth:p.net_worth??final.net_worth??null,damage:final.player_damage??null,healing:final.player_healing??null,objectiveDamage:final.boss_damage??null,buildId:raw.hero_build_ids?.[p.account_id]||null,purchases,abilities,abilityEvents,damageSources,damageSourceTimeline,timelineVerified,soulSources,soulSourceTimeline,soulsEarned:soulSourceTimeline.at(-1)?.total??null,sourceTotal:damageSources.length?damageSources.reduce((s,x)=>s+x.damage,0):null,damageTimeline:stats.filter(s=>typeof s.player_damage==='number').map(s=>({time:s.time_stamp_s,value:s.player_damage})),netWorthTimeline:stats.filter(s=>typeof s.net_worth==='number').map(s=>({time:s.time_stamp_s,value:s.net_worth}))};
 })};
}
/** The order a player took their abilities to tier 3: each ability's first tier 3 upgrade, earliest first,
    in the ranked build's skill shape ({id, slot, name, image, index, time, tier}). */
export function tierThreeOrder(player){const abilities=new Map((player.abilities||[]).map(a=>[a.id,a]));const bySlot=new Map();for(const e of [...(player.abilityEvents||[])].sort((a,b)=>a.time-b.time||a.index-b.index)){const a=abilities.get(e.id);if(e.tier===3&&a&&!bySlot.has(a.slot))bySlot.set(a.slot,{...a,index:e.index,time:e.time,tier:3})}return [...bySlot.values()]}
export function inventoryAt(player,time){return player.purchases.filter(i=>i.type==='upgrade'&&i.time<=time&&(!i.soldTime||i.soldTime>time))}
export function groupMatches(matches){const groups=new Map();for(const m of matches){const date=m.event.date||new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(m.startTime*1000));const key=date+'|'+m.event.name;const group=groups.get(key)||{key,date,name:m.event.name,matches:[]};group.matches.push(m);groups.set(key,group)}return [...groups.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(g=>({...g,matches:g.matches.sort((a,b)=>b.startTime-a.startTime)}))}
