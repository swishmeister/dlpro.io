'use client';

import {useState} from 'react';
import {CalendarDays, ChevronDown, ChevronRight} from 'lucide-react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {ScrimPatch} from '@/lib/scrim-standings';
import {ScrimRankings} from './TeamRankingPanels';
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
  return <article className="scrim-game">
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
          <h2><CalendarDays size={16} aria-hidden="true"/>{date}</h2>
          <ul className="scrim-games">
            {games.map(match => <li key={match.id}><ScrimCard match={match} onOpen={onOpen}/></li>)}
          </ul>
        </section>)}
  </>;
}

export default function ScrimArchive({teams, patches, rankedMatchCount, teamRegions}: {
  teams: ScrimTeam[]; patches: ScrimPatch[]; rankedMatchCount: number; teamRegions: Record<string, string | undefined>;
}) {
  const [team, setTeam] = useState('');
  const [region, setRegion] = useState('');
  const [patchId, setPatchId] = useState('');
  const [selected, setSelected] = useState<SavedMatch | null>(null);
  const latest = patches[0];
  const patch = patches.find(option => option.id === patchId) ?? latest;
  const visibleTeams = teams.filter(({name}) => !region || teamRegions[name] === region);
  const visibleMatches = patch.matches.filter(match =>
    (!region || match.regions.includes(region)) &&
    (!team || match.sides.some(side => side.name === team)));
  const changeRegion = (selected: string) => {
    setRegion(selected);
    if (team && selected && teamRegions[team] !== selected) setTeam('');
  };

  return <main className="scrim-archive">
    <ProArchiveNav current="scrims"/>
    <section className="section-banner archive-banner">
      <div>
        <h1>Scrims</h1>
        <p>Custom matches with at least four teammates from a tracked roster.</p>
      </div>
      <div className="section-banner-count"><strong>{visibleMatches.length}</strong><span>Matches</span></div>
    </section>
    {patch === latest && patch.id !== 'unknown' && <PatchNotice matchCount={rankedMatchCount}/>}
    <div className="scrim-content">
      <div>
        <div className="scrim-filters">
          <label className="select">
            <select aria-label="Filter scrims by patch" value={patch.id} onChange={event => setPatchId(event.target.value)}>
              {patches.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true"/>
          </label>
          <label className="select">
            <select aria-label="Filter scrims by region" value={region} onChange={event => changeRegion(event.target.value)}>
              <option value="">All regions</option>
              <option value="NA">NA</option>
              <option value="EU">EU</option>
            </select>
            <ChevronDown size={15} aria-hidden="true"/>
          </label>
          <label className="select">
            <select aria-label="Filter scrims by team" value={team} onChange={event => setTeam(event.target.value)}>
              <option value="">All teams</option>
              {visibleTeams.map(roster => <option key={roster.name} value={roster.name}>{roster.name}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true"/>
          </label>
        </div>
        <ScrimGames matches={visibleMatches} onOpen={setSelected}/>
        {!visibleMatches.length && <p className="empty-state">No qualifying scrims {team && `for ${team} `}on this patch.</p>}
      </div>
      <ScrimRankings standings={patch.standings.filter(standing => !region || standing.region === region)}/>
    </div>
    {selected && <SavedMatchDialog match={selected} onClose={() => setSelected(null)}/>}
  </main>;
}
