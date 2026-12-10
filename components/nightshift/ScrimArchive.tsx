'use client';

import {ChevronRight, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {ScrimPatch} from '@/lib/scrim-standings';
import {ScrimRankings} from './TeamRankingPanels';
import SelectMenu from './SelectMenu';
import MultiSelect from './MultiSelect';
import FilterMenu, {FilterMenuRow} from './FilterMenu';
import {combinedScrimStandings} from '@/lib/scrim-combine';
import type {ScrimRatingContext} from '@/lib/scrim-standings';
import PatchNotice from './PatchNotice';
import type {ScrimMatch, ScrimSide, ScrimTeam} from '@/lib/scrims';
import SavedMatchDialog, {type SavedMatch} from './SavedMatchDialog';
import {TeamName} from './TeamIdentity';
import ProArchiveNav from './ProArchiveNav';
import {RegionBadge} from './ArchiveBadges';

const timezone = 'America/New_York';
const day = new Intl.DateTimeFormat('en-US', {
  timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
});
export const matchDay = (seconds: number) => day.format(seconds * 1000);
const time = new Intl.DateTimeFormat('en-US', {timeZone: timezone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short'});
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function Side({side, won}: {side: ScrimSide; won: boolean}) {
  return <span className="scrim-side">
    <span className="scrim-side-title">
      <strong><TeamName name={side.name} logo/></strong>
      {won && <span className="scrim-winner">Victory</span>}
    </span>
    <span className="scrim-lineup">
      {side.heroes.map((hero, index) => {
        const image = heroMinimapIcon(hero.id, hero.image);
        return image
          ? <img key={index} src={image} alt={hero.name} title={hero.name} width={28} height={28} loading="lazy"/>
          : <span key={index} className="scrim-hero-fallback" title={hero.name}>{hero.name}</span>;
      })}
    </span>
    {side.name && <small>{side.registeredPlayers} roster players</small>}
  </span>;
}

export function ScrimCard({match, onOpen, showType}: {
  match: ScrimMatch; onOpen: (match: SavedMatch) => void; showType?: boolean;
}) {
  return <article className="scrim-game" data-winner={match.winner === 0 || match.winner === 1 ? match.winner : undefined}>
    <button type="button" className="match-row-open" aria-haspopup="dialog"
      aria-label={`View ${match.sides.map(side => side.name ?? 'Opponents').join(' vs ')} scrim #${match.id}`}
      onClick={() => onOpen({url: `/data/scrims/${match.id}.json`, kind: 'scrim', teams: match.sides.map(side => side.name)})}/>
    <span className="scrim-game-meta">
      {showType && <strong className="scrim-card-type">Scrim</strong>}
      <time dateTime={new Date(match.startTime * 1000).toISOString()}>{time.format(match.startTime * 1000)}</time>
      <span>{clock(match.duration)} · #{match.id}</span>
      <span className="scrim-game-regions">
        {match.regions.length ? match.regions.map(region => <RegionBadge key={region} region={region}/>) : 'Region unavailable'}
      </span>
    </span>
    <span className="scrim-teams">
      <Side side={match.sides[0]} won={match.winner === 0}/>
      <span className="scrim-versus">vs</span>
      <Side side={match.sides[1]} won={match.winner === 1}/>
    </span>
    <ChevronRight size={17} className="scrim-open-icon" aria-hidden="true"/>
  </article>;
}

export function ScrimGames({matches, onOpen}: {matches: ScrimMatch[]; onOpen: (match: SavedMatch) => void}) {
  const grouped = new Map<string, ScrimMatch[]>();
  for (const match of matches) {
    const date = matchDay(match.startTime);
    const group = grouped.get(date) ?? [];
    group.push(match);
    grouped.set(date, group);
  }
  return <>
        {[...grouped].map(([date, games]) => <section className="scrim-day" key={date}>
          <h2>{date}</h2>
          <ul className="scrim-games">
            {games.map(match => <li key={match.id}><ScrimCard match={match} onOpen={onOpen}/></li>)}
          </ul>
        </section>)}
  </>;
}

export default function ScrimArchive({teams, patches, rankedMatchCount, teamRegions, context}: {
  teams: ScrimTeam[]; patches: ScrimPatch[]; rankedMatchCount: number; teamRegions: Record<string, string | undefined>;
  context: ScrimRatingContext;
}) {
  const [team, setTeam] = useState('');
  const [region, setRegion] = useState('');
  const latest = patches[0];
  // Patches: any mix, the newest by default (null is every patch).
  const defaultPatches = [latest.id];
  const [patchIds, setPatchIds] = useState<string[] | null>(defaultPatches);
  const [selected, setSelected] = useState<SavedMatch | null>(null);
  const chosen = patches.filter(option => !patchIds || patchIds.includes(option.id));
  const visibleTeams = teams.filter(({name}) => !region || teamRegions[name] === region);
  const standings = useMemo(() => combinedScrimStandings(patches.filter(option => !patchIds || patchIds.includes(option.id)), context),
    [patches, patchIds, context]);
  const visibleMatches = chosen.flatMap(option => option.matches).sort((a, b) => b.startTime - a.startTime).filter(match =>
    (!region || match.regions.includes(region)) &&
    (!team || match.sides.some(side => side.name === team)));
  const active = Number(String(patchIds) !== String(defaultPatches)) + Number(Boolean(region)) + Number(Boolean(team));
  const changeRegion = (selected: string) => {
    setRegion(selected);
    if (team && selected && teamRegions[team] !== selected) setTeam('');
  };

  return <main className="scrim-archive">
    <ProArchiveNav current="scrims"/>
    <h1 className="sr-only">Scrims</h1>
    {chosen.length === 1 && chosen[0] === latest && latest.id !== 'unknown' && <PatchNotice matchCount={rankedMatchCount}/>}
    <div className="scrim-content">
      <div>
        <div className="scrim-filters">
          <FilterMenu active={active}>
            <FilterMenuRow label="Patch">
              <MultiSelect className="multi-select-wide patch-filter" label="Filter scrims by patch" noun={['patch', 'patches']} selected={patchIds}
                options={patches.map(option => ({id: option.id, label: option.name, count: option.matches.length}))} onChange={setPatchIds}/>
            </FilterMenuRow>
            <FilterMenuRow label="Region">
              <SelectMenu label="Filter scrims by region" value={region} onChange={changeRegion}
                options={[{value: '', label: 'All regions'}, {value: 'NA', label: 'NA'}, {value: 'EU', label: 'EU'}]}/>
            </FilterMenuRow>
            <FilterMenuRow label="Team">
              <SelectMenu className="multi-select-wide" label="Filter scrims by team" value={team} onChange={setTeam}
                options={[{value: '', label: 'All teams'}, ...visibleTeams.map(roster => ({value: roster.name, label: roster.name}))]}/>
            </FilterMenuRow>
            <button type="button" className="draft-clear filter-menu-clear" disabled={!active}
              onClick={() => {setPatchIds(defaultPatches); setRegion(''); setTeam('');}}>
              <X size={14} aria-hidden="true"/>Reset filters
            </button>
          </FilterMenu>
        </div>
        <ScrimGames matches={visibleMatches} onOpen={setSelected}/>
        {!visibleMatches.length && <p className="empty-state">No qualifying scrims {team && `for ${team} `}on {chosen.length === 1 ? 'this patch' : 'these patches'}.</p>}
      </div>
      <ScrimRankings standings={standings.filter(standing => !region || standing.region === region)}/>
    </div>
    {selected && <SavedMatchDialog match={selected} onClose={() => setSelected(null)}/>}
  </main>;
}
