'use client';
import {useState,useEffect,useLayoutEffect} from 'react';
import {CalendarDays,Search,ChevronDown,X,Download} from 'lucide-react';
import events from '@/lib/data/events.json';
import {groupMatches} from '@/lib/deadlock.mjs';
import SeriesCard from '@/components/nightshift/SeriesCard';
import SeriesOverview from '@/components/nightshift/SeriesOverview';
import Dialog from '@/components/nightshift/Dialog';
import {PlayerDetails, Scoreboard} from '@/components/nightshift/ArchiveMatchDetails';
type M=any;type P=any;
type EventGroup = {key: string; date: string; name: string; matches: M[]};
type MatchLoad = {status: 'loading'} | {status: 'error'; message: string};
const seriesKey = (match: M) =>
 match.event.series ? `series-${match.event.series.id}` : `match-${match.id}`;
const dateLabel=(date:string)=>new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
export default function Home(){const [query,setQuery]=useState(''),[region,setRegion]=useState('All regions'),[imports,setImports]=useState<M[]>([]),[expandedSeries,setExpandedSeries]=useState<string|null>(null),[expanded,setExpanded]=useState<string|null>(null),[cache,setCache]=useState<Record<string,M>>({}),[matchLoads,setMatchLoads]=useState<Record<string,MatchLoad>>({}),[player,setPlayer]=useState<{match:M,slot:number}|null>(null);
 useEffect(()=>{try{const v2=JSON.parse(localStorage.getItem('nightshift-imports-v2')||'null');if(Array.isArray(v2))setImports(v2);else{const v1=JSON.parse(localStorage.getItem('nightshift-v1')||'null');if(v1?.matches)setImports(v1.matches.filter((m:M)=>!['66466563','66484528'].includes(m.id)&&!events.some(e=>e.id===m.id)).map((m:M)=>({...m,detailUrl:null})))}}catch{}},[]);
 const matches=[...events,...imports.filter(m=>!events.some(e=>e.id===m.id))];
 const term=query.trim().toLowerCase();
 const eventGroups: EventGroup[] = groupMatches(matches);
 const groups=eventGroups.map(group=>{
  const series=new Map<string,M[]>();
  for(const match of group.matches){
   if(region!=='All regions'&&match.event.region!==region)continue;
   const key=seriesKey(match);
   const games=series.get(key) ?? [];
   games.push(match);
   series.set(key,games);
  }
  const visibleSeries=[...series.entries()].filter(([,games])=>games.some(match=>
   `${match.id} ${match.event.name} ${Object.values(match.event.teamNames||{}).join(' ')} ${match.players.map((p:P)=>p.name+' '+p.hero).join(' ')}`.toLowerCase().includes(term)
  ));
  return {...group,series:visibleSeries};
 }).filter(group=>group.series.length);

 const activeSeries=expandedSeries ? matches.filter(match=>seriesKey(match)===expandedSeries) : [];
 const selectedGame=activeSeries.find(game=>game.id===expanded);
 const detail=selectedGame ? cache[selectedGame.id] : undefined;
 const load=selectedGame ? matchLoads[selectedGame.id] : undefined;

 const dialogOpen=activeSeries.length>0;
 useLayoutEffect(()=>{
  if(!dialogOpen)return;
  const oldOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  return ()=>{document.body.style.overflow=oldOverflow};
 },[dialogOpen]);

 function openSeries(key: string) {
  setExpandedSeries(key);
  setExpanded(null);
 }
 function closeArchiveDetails() {
  setPlayer(null);
  setExpanded(null);
  setExpandedSeries(null);
 }
 function closePlayer() {
  setPlayer(null);
 }
 function closeGame() {
  setPlayer(null);
  setExpanded(null);
 }
 async function loadMatch(match: M) {
  if(cache[match.id] || matchLoads[match.id]?.status==='loading')return;
  if(match.schemaVersion===2 && match.players[0]?.damageSourceTimeline){
   setCache(current=>({...current,[match.id]:match}));
   return;
  }

  setMatchLoads(current=>({...current,[match.id]:{status:'loading'}}));
  try {
   const response=await fetch(match.detailUrl || `/api/matches/${match.id}`);
   const detail=await response.json();
   if(!detail || typeof detail!=='object')throw new Error('Unable to load this match.');
   if(!response.ok || !('players' in detail) || !Array.isArray(detail.players)){
    const message='error' in detail && typeof detail.error==='string' ? detail.error : 'Unable to load this match.';
    throw new Error(message);
   }
   setCache(current=>({...current,[match.id]:{...detail,event:match.event}}));
  } catch(error) {
   const message=error instanceof Error ? error.message : 'Unable to load this match.';
   setMatchLoads(current=>({...current,[match.id]:{status:'error',message}}));
  }
 }
 function openMatch(match: M) {
  setExpanded(match.id);
  void loadMatch(match);
 }
 function exportImports(){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:2,imports},null,2)],{type:'application/json'}));a.href=u;a.download='nightshift-imports.json';a.click();URL.revokeObjectURL(u)}
 return <div className="app"><main>
 <section className="section-banner archive-banner">
  <div><p className="section-kicker">Tournament archive</p><h1>Night Shift</h1><p>Series results, drafts, and builds from the downloaded events.</p></div>
  <div className="section-banner-count"><strong>{events.length}</strong><span>Archived games</span></div>
 </section>
 <div className="collection-tools"><label className="search"><Search size={18}/><input aria-label="Search tournament matches" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search a team, player, hero, or match ID"/></label><label className="select"><select aria-label="Filter by region" value={region} onChange={e=>setRegion(e.target.value)}><option>All regions</option><option>NA</option><option>EU</option><option>APAC</option></select><ChevronDown size={15}/></label></div><div className="event-groups">
  {groups.map(group=>
   <section className="event-group" key={group.key}>
    <div className="event-heading event-brand-heading">
     {group.matches.some(match=>match.event.series)&&<img src="/branding/night-shift-na.webp" alt=""/>}
     <div>
      <div className="event-date"><CalendarDays size={16}/><time dateTime={group.date}>{dateLabel(group.date)}</time></div>
      <h2>{group.name}</h2>
     </div>
    </div>
    <div className="event-series">
     {group.series.map(([key,games])=>
      <SeriesCard key={key} matches={games} onOpen={()=>openSeries(key)}/>
     )}
    </div>
   </section>
  )}
 </div>{!groups.length&&<div className="empty-state">No matches found. Try a different search or region.</div>}<div className="archive-note"><CalendarDays size={16}/><p>Night Shift #65 and #64: the latest two completed NA/EU editions verified for this collection. Events are grouped by their recorded date; matches after midnight UTC stay with the same event.</p></div>
 <footer><span>DLPRO <b>Independent Deadlock analysis</b></span><div>{imports.length>0&&<button onClick={exportImports}><Download size={13}/>Export imports</button>}<a href="https://api.deadlock-api.com/docs" target="_blank" rel="noreferrer">Deadlock API</a><span>Game assets © Valve</span></div></footer></main>
 {activeSeries.length>0&&<Dialog label="Series overview" className="series-dialog" onClose={closeArchiveDetails}>
  <button className="icon-button series-dialog-close" aria-label="Close series" onClick={closeArchiveDetails}><X size={22}/></button>
  <SeriesOverview key={expandedSeries} matches={activeSeries} onOpenGame={openMatch}/>
 </Dialog>}
 {selectedGame&&<Dialog key={selectedGame.id} label="Match details" layered className="match-detail-dialog" onClose={closeGame}>
  <div className="match-dialog-nav">
   <button className="secondary" onClick={closeGame}>Back to series</button>
   <button className="icon-button" aria-label="Close match details" onClick={closeGame}><X size={22}/></button>
  </div>
  {detail ? <Scoreboard match={detail} onPlayer={(slot:number)=>setPlayer({match:detail,slot})}/> :
   <div className="load-state" role="status">
    {load?.status==='error' ? <>
     {load.message}
     <button onClick={()=>void loadMatch(selectedGame)}>Try again</button>
    </> : 'Loading match details…'}
   </div>}
 </Dialog>}
 {player&&<Dialog label="Player match details" layered wide onClose={closePlayer}>
  <PlayerDetails key={player.match.id} match={player.match} initialSlot={player.slot} onClose={closePlayer} onBack={closePlayer}/>
 </Dialog>}
 </div>
}
