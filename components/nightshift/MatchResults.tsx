'use client';
import {useState,useEffect,useLayoutEffect,useMemo} from 'react';
import {groupMatches} from '@/lib/deadlock.mjs';
import MultiSelect, {TierMultiSelect} from '@/components/nightshift/MultiSelect';
import FilterMenu, {FilterMenuRow} from '@/components/nightshift/FilterMenu';
import {regionOptions} from '@/lib/draft-filters';
import {X} from 'lucide-react';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import {eventLinks} from '@/lib/event-links';
import SeriesCard, {EventHeading} from '@/components/nightshift/SeriesCard';
import {SeriesDialog} from '@/components/nightshift/SeriesOverview';
import Dialog from '@/components/nightshift/Dialog';
import {PlayerDetails, Scoreboard, matchTitle} from '@/components/nightshift/ArchiveMatchDetails';
import {archiveSeriesKey} from '@/lib/pro-results';
type M=any;
type SeriesLoad = {status: 'loading'} | {status: 'error'; message: string} | {status: 'ready'; games: M[]};
type EventGroup = {key: string; date: string; name: string; matches: M[]};
type MatchLoad = {status: 'loading'} | {status: 'error'; message: string};
const seriesKey = archiveSeriesKey;
/* The Filters menu, as on Draft stats: any mix of regions, tiers, tournaments and teams (null is all of them). */
type ResultsFilter = {regions: string[] | null; tiers: string[] | null; events: string[] | null; teams: string[] | null};
const noFilter: ResultsFilter = {regions: null, tiers: null, events: null, teams: null};
const matchTeams = (match: M): string[] => match.event.series?.teams ?? Object.values(match.event.teamNames ?? {});
function countSeries(list: M[], keys: (match: M) => string[]) {
 const groups = new Map<string, Set<string>>();
 for (const match of list) for (const key of keys(match)) {
  const group = groups.get(key) ?? new Set<string>();
  group.add(seriesKey(match));
  groups.set(key, group);
 }
 return new Map([...groups].map(([key, group]) => [key, group.size]));
}
const passes = (selected: string[] | null, value: string) => !selected || selected.includes(value);
/* Match Results' list, filters and series windows. events is the official archive without each game's players and
   draft (the server page sends only what the list shows); a series' full games load when it is opened. Matches
   imported in this browser (localStorage) are complete already. */
export default function MatchResults({events}: {events: M[]}){const [seriesLoads,setSeriesLoads]=useState<Record<string,SeriesLoad>>({}),[filter,setFilter]=useState<ResultsFilter>(noFilter),[imports,setImports]=useState<M[]>([]),[expandedSeries,setExpandedSeries]=useState<string|null>(null),[expanded,setExpanded]=useState<string|null>(null),[cache,setCache]=useState<Record<string,M>>({}),[matchLoads,setMatchLoads]=useState<Record<string,MatchLoad>>({}),[player,setPlayer]=useState<{match:M,slot:number}|null>(null);
 useEffect(()=>{try{const v2=JSON.parse(localStorage.getItem('nightshift-imports-v2')||'null');if(Array.isArray(v2))setImports(v2);else{const v1=JSON.parse(localStorage.getItem('nightshift-v1')||'null');if(v1?.matches)setImports(v1.matches.filter((m:M)=>!['66466563','66484528'].includes(m.id)&&!events.some(e=>e.id===m.id)).map((m:M)=>({...m,detailUrl:null})))}}catch{}},[events]);
 // The archive is large, so the list is only rebuilt when the data, search or region changes, not on
 // every click that opens a series or game (those state changes re-render this component too).
 const matches=useMemo(()=>[...events,...imports.filter(m=>!events.some(e=>e.id===m.id))],[events,imports]);
 // Each filter's choices and counts come from the matches the filters above it leave, as on Draft stats.
 const byRegion=useMemo(()=>matches.filter(match=>passes(filter.regions,match.event.region)),[matches,filter.regions]);
 const byTier=useMemo(()=>byRegion.filter(match=>passes(filter.tiers,match.event.tier ?? '')),[byRegion,filter.tiers]);
 const byEvent=useMemo(()=>byTier.filter(match=>passes(filter.events,match.event.name)),[byTier,filter.events]);
 const shown=useMemo(()=>byEvent.filter(match=>!filter.teams||matchTeams(match).some(team=>filter.teams!.includes(team))),[byEvent,filter.teams]);
 const shownIds=useMemo(()=>new Set(shown.map(match=>match.id)),[shown]);
 const regionCounts=useMemo(()=>countSeries(matches,match=>[match.event.region]),[matches]);
 const tierCounts=useMemo(()=>Object.fromEntries(countSeries(byRegion,match=>[match.event.tier ?? ''])),[byRegion]);
 const eventCounts=useMemo(()=>countSeries(byTier,match=>[match.event.name]),[byTier]);
 const teamCounts=useMemo(()=>countSeries(byEvent,matchTeams),[byEvent]);
 const active=Object.values(filter).filter(value=>value!==null).length;
 const change=(next: Partial<ResultsFilter>)=>setFilter(current=>({...current,...next}));
 const groups=useMemo(()=>(groupMatches(matches) as EventGroup[]).map(group=>{
  const series=new Map<string,M[]>();
  for(const match of group.matches){
   if(!shownIds.has(match.id))continue;
   const key=seriesKey(match);
   const games=series.get(key) ?? [];
   games.push(match);
   series.set(key,games);
  }
  return {...group,series:[...series.entries()]};
 }).filter(group=>group.series.length),[matches,shownIds]);

 // An imported series is shown from this browser's copy; an archived one once /api/pro-series has sent its games.
 const importedSeries=useMemo(()=>expandedSeries ? imports.filter(match=>seriesKey(match)===expandedSeries) : [],[imports,expandedSeries]);
 const seriesLoad=expandedSeries ? seriesLoads[expandedSeries] : undefined;
 const activeSeries=useMemo(()=>importedSeries.length ? importedSeries : seriesLoad?.status==='ready' ? seriesLoad.games : [],[importedSeries,seriesLoad]);
 const selectedGame=activeSeries.find(game=>game.id===expanded);
 const detail=selectedGame ? cache[selectedGame.id] : undefined;
 const load=selectedGame ? matchLoads[selectedGame.id] : undefined;

 const dialogOpen=expandedSeries!==null;
 useLayoutEffect(()=>{
  if(!dialogOpen)return;
  const oldOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  return ()=>{document.body.style.overflow=oldOverflow};
 },[dialogOpen]);

 function openSeries(key: string) {
  setExpandedSeries(key);
  setExpanded(null);
  if(!imports.some(match=>seriesKey(match)===key))void loadSeries(key);
 }
 async function loadSeries(key: string) {
  const known=seriesLoads[key];
  if(known && known.status!=='error')return;
  setSeriesLoads(current=>({...current,[key]:{status:'loading'}}));
  try {
   const response=await fetch(`/api/pro-series?key=${encodeURIComponent(key)}`);
   const body=await response.json() as {games?: M[]; error?: string};
   if(!response.ok || !body.games)throw new Error(body.error ?? 'Unable to load this series.');
   setSeriesLoads(current=>({...current,[key]:{status:'ready',games:body.games!}}));
  } catch(error) {
   const message=error instanceof Error ? error.message : 'Unable to load this series.';
   setSeriesLoads(current=>({...current,[key]:{status:'error',message}}));
  }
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
 // The rendered archive list, kept across clicks. openSeries only calls state setters, so the first
 // render's copy of it stays correct.
 const seriesList=useMemo(()=>groups.map(group=>
  <section className="event-group" key={group.key}>
   <EventHeading name={group.name} date={group.date} nightShift={group.name.startsWith('Night Shift #')} tier={group.matches.find(match => match.event.tier)?.event.tier}
    links={eventLinks(group.matches.map(match => match.event))}/>
   <div className="event-series">
    {group.series.map(([key,games])=>
     <SeriesCard key={key} matches={games} onOpen={()=>openSeries(key)}/>
    )}
   </div>
  </section>
 ),[groups]);
 function exportImports(){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:2,imports},null,2)],{type:'application/json'}));a.href=u;a.download='nightshift-imports.json';a.click();URL.revokeObjectURL(u)}
 return <div className="app"><main>
 <ProArchiveNav current="night-shift"/>
 <h1 className="sr-only">Pro Hub: match results</h1>
 <div className="night-shift-archive">
 <div className="collection-tools results-filters">
  <FilterMenu active={active}>
   <FilterMenuRow label="Region">
    <MultiSelect label="Filter results by region" noun={['region','regions']} selected={filter.regions}
     options={regionOptions.map(option=>({...option,count:regionCounts.get(option.id) ?? 0}))} onChange={regions=>change({regions})}/>
   </FilterMenuRow>
   <FilterMenuRow label="Tier">
    <TierMultiSelect label="Filter results by tournament tier" selected={filter.tiers} counts={tierCounts} onChange={tiers=>change({tiers})}/>
   </FilterMenuRow>
   <FilterMenuRow label="Tournament">
    <MultiSelect className="multi-select-wide compact-filter" label="Filter results by tournament" noun={['tournament','tournaments']} selected={filter.events}
     options={[...eventCounts].map(([id,count])=>({id,label:id,count}))} onChange={events=>change({events})}/>
   </FilterMenuRow>
   <FilterMenuRow label="Team">
    <MultiSelect className="multi-select-wide" label="Filter results by team" noun={['team','teams']} selected={filter.teams}
     options={[...teamCounts].sort(([a],[b])=>a.localeCompare(b)).map(([id,count])=>({id,label:id,count}))} onChange={teams=>change({teams})}/>
   </FilterMenuRow>
   <button type="button" className="draft-clear filter-menu-clear" onClick={()=>setFilter(noFilter)} disabled={!active}>
    <X size={14} aria-hidden="true"/>Reset filters
   </button>
  </FilterMenu>
 </div><div className="event-groups">
  {seriesList}
 </div>{!groups.length&&<div className="empty-state">No matches found. Try other filters.</div>}<div className="archive-note"><p>Events are grouped by their recorded date.</p></div>
 </div>
 <footer><span>DLPRO <b>Independent Deadlock analysis</b></span><div>{imports.length>0&&<button onClick={exportImports}>Export imports</button>}<a href="https://api.deadlock-api.com/docs" target="_blank" rel="noreferrer">Deadlock API</a><span>Game assets © Valve</span></div></footer></main>
 {activeSeries.length>0 ? <SeriesDialog key={expandedSeries} matches={activeSeries} onClose={closeArchiveDetails} onOpenGame={openMatch}/>
  : expandedSeries && <Dialog label="Series" title="Series overview" className="series-dialog" onClose={closeArchiveDetails}>
   <div className="load-state" role="status">
    {seriesLoad?.status==='error' ? <>{seriesLoad.message}<button onClick={()=>void loadSeries(expandedSeries)}>Try again</button></> : 'Loading series…'}
   </div>
  </Dialog>}
 {selectedGame&&<Dialog key={selectedGame.id} label="Match details" layered className="match-detail-dialog" title={detail ? matchTitle(detail) : 'Match details'} onClose={closeGame}>
  {detail ? <Scoreboard match={detail} onPlayer={(slot:number)=>setPlayer({match:detail,slot})}/> :
   <div className="load-state" role="status">
    {load?.status==='error' ? <>
     {load.message}
     <button onClick={()=>void loadMatch(selectedGame)}>Try again</button>
    </> : 'Loading match details…'}
   </div>}
 </Dialog>}
 {player&&<Dialog label="Player match details" layered wide onClose={closePlayer}>
  <PlayerDetails key={player.match.id} match={player.match} initialSlot={player.slot} onClose={closePlayer}/>
 </Dialog>}
 </div>
}
