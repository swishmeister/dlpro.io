'use client';

import {useState} from 'react';
import type {TeamHistory} from '@/lib/team-history';
import PlayerNameLink from './PlayerNameLink';
import SavedMatchDialog, {type SavedMatch} from './SavedMatchDialog';
import {ScrimGames} from './ScrimArchive';
import SeriesCard, {EventHeading} from './SeriesCard';
import {SeriesDialog} from './SeriesOverview';
import {TeamLogo} from './TeamIdentity';
import TrophyCabinet from './TrophyCabinet';

const points = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});

function TeamRank({rank, label, href}: {rank: TeamHistory['proRank']; label: string; href: string}) {
  return <a className="team-profile-rank" data-first={rank?.place === 1 || undefined} href={href}>
    <span>{label}</span>
    {rank ? <><strong>#{rank.place} <small>{rank.region}</small></strong><span>{points.format(rank.rating)} Elo</span></>
      : <strong>Unranked</strong>}
  </a>;
}

export default function TeamProfile({team}: {team: TeamHistory}) {
  const [view, setView] = useState<'scrims' | 'official'>('official');
  const [series, setSeries] = useState<TeamHistory['official'][number]['series'][number] | null>(null);
  const [selected, setSelected] = useState<SavedMatch | null>(null);
  const firstPlace = team.proRank?.place === 1 || team.scrimRank?.place === 1;
  const officialCount = team.official.reduce((count, event) => count + event.series.length, 0);

  return <main className="scrim-archive team-profile">
    <section className={`section-banner archive-banner team-banner${firstPlace ? ' gold-banner' : ''}`}>
      <div className="team-profile-heading"><TeamLogo team={team.name}/><h1>{team.name}</h1></div>
      <div className="team-profile-ranks">
        <TeamRank rank={team.proRank} label="Pro ranking" href={team.region ? `/pro#standings-${team.region}` : '/pro'}/>
        <TeamRank rank={team.scrimRank} label="Scrimmage ranking" href={team.region ? `/pro/scrims#scrim-rankings-${team.region}` : '/pro/scrims'}/>
      </div>
    </section>
    <TrophyCabinet trophies={team.trophies}/>
    <div className="scrim-content">
      <div>
        <div className="team-history-tabs" role="group" aria-label="Match type">
          <button type="button" aria-pressed={view === 'official'} onClick={() => setView('official')}>Pro matches <span>{officialCount}</span></button>
          <button type="button" aria-pressed={view === 'scrims'} onClick={() => setView('scrims')}>Scrims <span>{team.scrims.length}</span></button>
        </div>
        {view === 'scrims' && (team.scrims.length
          ? <ScrimGames matches={team.scrims} onOpen={setSelected}/>
          : <p className="empty-state">No scrims in the archive yet.</p>)}
        {view === 'official' && (team.official.length
          ? <div className="night-shift-archive event-groups">
            {team.official.map(event => <section className="event-group" key={`${event.date}:${event.name}`}>
              <EventHeading name={event.name} date={event.date} nightShift={event.name.startsWith('Night Shift')}/>
              <div className="event-series">
                {event.series.map(series => <SeriesCard key={series.id} matches={series.matches} onOpen={() => setSeries(series)}/>)}
              </div>
            </section>)}
          </div>
          : <p className="empty-state">No official matches in the archive yet.</p>)}
      </div>
      <aside className="scrim-rosters team-profile-roster" aria-labelledby="team-roster-heading">
        <h2 id="team-roster-heading">Roster</h2>
        {team.roster.length ? <ul>{team.roster.map(player => <li key={player.accountId ?? player.name}>
          <PlayerNameLink accountId={player.accountId} name={player.name}/>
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
