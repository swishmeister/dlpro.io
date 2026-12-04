'use client';

import {useState} from 'react';
import {CalendarDays, ChartLine} from 'lucide-react';
import {teamSlug} from '@/lib/team-brand';
import type {TeamHistory} from '@/lib/team-history';
import type {ScrimMatch} from '@/lib/scrims';
import {NationalityFlags, RegionBadge} from './ArchiveBadges';
import PlayerNameLink from './PlayerNameLink';
import SavedMatchDialog, {type SavedMatch} from './SavedMatchDialog';
import {matchDay, ScrimCard, ScrimGames} from './ScrimArchive';
import SeriesCard, {EventHeading} from './SeriesCard';
import {eventLinks} from '@/lib/event-links';
import {SeriesDialog} from './SeriesOverview';
import {TeamLogo} from './TeamIdentity';
import TrophyCabinet from './TrophyCabinet';

const points = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
type OfficialSeries = TeamHistory['official'][number]['series'][number];

function AllTeamMatches({team, onSeries, onScrim}: {
  team: TeamHistory; onSeries: (series: OfficialSeries) => void; onScrim: (match: SavedMatch) => void;
}) {
  type Entry = {date: number} & ({kind: 'pro'; series: OfficialSeries} | {kind: 'scrim'; match: ScrimMatch});
  const entries: Entry[] = [
    ...team.official.flatMap(event => event.series.map(series => ({
      kind: 'pro' as const, date: Math.max(...series.matches.map(match => match.startTime)), series,
    }))),
    ...team.scrims.map(match => ({kind: 'scrim' as const, date: match.startTime, match})),
  ];
  entries.sort((a, b) => b.date - a.date);
  const days = new Map<string, Entry[]>();
  for (const entry of entries) {
    const day = matchDay(entry.date);
    const matches = days.get(day) ?? [];
    matches.push(entry);
    days.set(day, matches);
  }
  if (!days.size) return <p className="empty-state">No matches in the archive yet.</p>;
  return <div className="night-shift-archive">
    {[...days].map(([day, entries]) => <section key={day} className="scrim-day">
      <h2><CalendarDays size={16} aria-hidden="true"/>{day}</h2>
      <ul className="scrim-games">
        {entries.map(entry => entry.kind === 'pro'
          ? <li key={`pro-${entry.series.id}`}><SeriesCard matches={entry.series.matches} showEvent perspective={team.name} onOpen={() => onSeries(entry.series)}/></li>
          : <li key={`scrim-${entry.match.id}`}><ScrimCard match={entry.match} onOpen={onScrim} showType/></li>)}
      </ul>
    </section>)}
  </div>;
}

function TeamRank({rank, label}: {rank: TeamHistory['proRank']; label: string}) {
  return <div className="team-profile-rank" data-first={rank?.place === 1 || undefined}>
    <span>{label}</span>
    {rank ? <><strong>{rank.place === null ? 'Provisional' : `#${rank.place}`} <small>{rank.region}</small></strong><span>{points.format(rank.rating)} Elo</span></>
      : <strong>Unranked</strong>}
  </div>;
}

export default function TeamProfile({team}: {team: TeamHistory}) {
  const [view, setView] = useState<'all' | 'scrims' | 'official'>('official');
  const [series, setSeries] = useState<OfficialSeries | null>(null);
  const [selected, setSelected] = useState<SavedMatch | null>(null);
  const firstPlace = team.proRank?.place === 1 || team.scrimRank?.place === 1;
  // The Pro Hub ranks NA and EU teams; a team rated there has a ranking details page.
  const rankingRegion = team.proRank && ['NA', 'EU'].includes(team.proRank.region) ? team.proRank.region : undefined;
  const officialCount = team.official.reduce((count, event) => count + event.series.length, 0);

  return <main className="scrim-archive team-profile">
    <section className={`section-banner archive-banner team-banner${firstPlace ? ' gold-banner' : ''}`}>
      <div className="team-profile-heading"><TeamLogo team={team.name}/>
        <div className="profile-identity-heading"><h1>{team.name}</h1>{team.region && <RegionBadge region={team.region}/>}</div>
      </div>
      <div className="team-profile-ranks">
        <TeamRank rank={team.proRank} label="Pro ranking"/>
        <TeamRank rank={team.scrimRank} label="Scrimmage ranking"/>
        {rankingRegion && <a className="team-profile-ranking-link" href={`/pro/rankings/${teamSlug(team.name)}?region=${rankingRegion}`} target="_self">
          <ChartLine size={16} aria-hidden="true"/>Team ranking
        </a>}
      </div>
    </section>
    <TrophyCabinet trophies={team.trophies}/>
    <div className="scrim-content">
      <div>
        <div className="profile-filters team-history-tabs" role="group" aria-label="Match type">
          <button type="button" aria-pressed={view === 'all'} onClick={() => setView('all')}>All matches <span>{officialCount + team.scrims.length}</span></button>
          <button type="button" aria-pressed={view === 'official'} onClick={() => setView('official')}>Pro matches <span>{officialCount}</span></button>
          <button type="button" aria-pressed={view === 'scrims'} onClick={() => setView('scrims')}>Scrims <span>{team.scrims.length}</span></button>
        </div>
        {view === 'all' && <AllTeamMatches team={team} onSeries={setSeries} onScrim={setSelected}/>}
        {view === 'scrims' && (team.scrims.length
          ? <ScrimGames matches={team.scrims} onOpen={setSelected}/>
          : <p className="empty-state">No scrims in the archive yet.</p>)}
        {view === 'official' && (team.official.length
          ? <div className="night-shift-archive event-groups">
            {team.official.map(event => <section className="event-group" key={`${event.date}:${event.name}`}>
              <EventHeading name={event.name} date={event.date} nightShift={event.name.startsWith('Night Shift')} tier={event.tier}
                links={eventLinks(event.series.flatMap(series => series.matches.map(match => match.event)))}/>
              <div className="event-series">
                {event.series.map(series => <SeriesCard key={series.id} matches={series.matches} perspective={team.name} onOpen={() => setSeries(series)}/>)}
              </div>
            </section>)}
          </div>
          : <p className="empty-state">No official matches in the archive yet.</p>)}
      </div>
      <aside className="scrim-rosters team-profile-roster" aria-labelledby="team-roster-heading">
        <h2 id="team-roster-heading">Roster</h2>
        {team.roster.length ? <ul>{team.roster.map(player => <li key={player.accountId ?? player.name}>
          <span className="team-roster-identity">
            <PlayerNameLink accountId={player.accountId} name={player.name}/>
            <NationalityFlags nationality={player.nationality}/>
          </span>
          {team.region && <RegionBadge region={team.region} showFlags={false}/>}
        </li>)}</ul> : <p className="muted">Roster unavailable.</p>}
        {team.rosterSource && <a className="team-roster-source" href={team.rosterSource} target="_blank" rel="noreferrer">Roster source · Liquipedia</a>}
      </aside>
    </div>
    {series && <SeriesDialog matches={series.matches} onClose={() => setSeries(null)} onOpenGame={match => {
      const game = series.matches.find(game => game.id === match.id);
      if (game) setSelected({kind: 'official', url: game.detailUrl, event: game.event});
    }}/>}
    {selected && <SavedMatchDialog match={selected} layered={Boolean(series)} onClose={() => setSelected(null)}/>}
  </main>;
}
