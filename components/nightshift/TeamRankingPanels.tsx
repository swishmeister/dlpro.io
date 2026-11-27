import {Trophy} from 'lucide-react';
import type {NightShiftStanding} from '@/lib/night-shift-standings';
import type {ScrimStanding} from '@/lib/scrim-standings';
import {minimumProSeries} from '@/lib/team-elo.mjs';
import {TeamName} from './TeamIdentity';
import {MvpPortraitFire} from './MvpFire';

const points = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const signed = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0, signDisplay: 'exceptZero'});

type TeamRow = {name: string; rating: number; wins: number; losses: number; change?: number};
function Table({teams, scrims = false}: {
  teams: TeamRow[];
  scrims?: boolean;
}) {
  return <table className="team-rating-table" aria-label={scrims ? 'Patch scrim Elo rankings' : 'Tournament Elo rankings'}>
    <thead><tr>
      <th scope="col">#</th>
      <th scope="col">Team</th>
      <th scope="col">W–L</th>
      {!scrims && <th scope="col">Series</th>}
      <th scope="col">Elo</th>
      {scrims && <th scope="col">Change</th>}
    </tr></thead>
    <tbody>{teams.map((team, index) => <tr key={team.name}>
      <td>{index + 1}</td>
      <th scope="row"><TeamName name={team.name} logo/></th>
      <td>{team.wins}–{team.losses}</td>{!scrims && <td>{team.wins + team.losses}</td>}<td>{points.format(team.rating)}</td>
      {scrims && <td data-trend={Math.sign(Math.round(team.change ?? 0))}>{signed.format(Math.round(team.change ?? 0))}</td>}
    </tr>)}</tbody>
  </table>;
}

export function NightShiftRankings({standings}: {standings: NightShiftStanding[]}) {
  return <aside className="team-ranking-sidebar" aria-label="Night Shift standings">
    {standings.map(({region, champion, teams}) => <section className="team-ranking-panel" key={region}
      aria-labelledby={`standings-${region}`}>
      <h2 id={`standings-${region}`}>{region} Pro rankings</h2>
      {champion ? <div className="champion-summary champion-mvp">
        <span className="champion-fire"><MvpPortraitFire seed={`champion:${region}:${champion.name}`}/></span>
        <span className="champion-label"><Trophy size={14} aria-hidden="true"/> Reigning champion</span>
        <strong><TeamName name={champion.name} logo/></strong>
        <span><a href={champion.url} target="_blank" rel="noreferrer">Night Shift #{champion.edition}</a>
          {champion.streak > 1 ? ` · ${champion.streak} titles in a row` : ' · 1 title'}</span>
      </div> : <p className="team-ranking-note">No completed final in the archive.</p>}
      {teams.length > 0 ? <Table teams={teams}/>
        : <p className="team-ranking-note">No teams have completed {minimumProSeries} A- or B-tier series yet.</p>}
    </section>)}
  </aside>;
}

export function ScrimRankings({standings}: {standings: ScrimStanding[]}) {
  return <aside className="team-ranking-sidebar" aria-label="Scrimmage standings">
    {standings.map(({region, rated, teams}) => <section key={region} className="team-ranking-panel"
      aria-labelledby={`scrim-rankings-${region}`}>
      <h2 id={`scrim-rankings-${region}`}>{region} Scrimmage ranking</h2>
      <p className="team-ranking-note">{rated ? `${rated} rated ${rated === 1 ? 'scrim' : 'scrims'} on this patch` : 'No rated scrims on this patch yet.'}</p>
      {teams.length > 0 && <Table teams={teams} scrims/>}
    </section>)}
    <p className="team-ranking-note">Scrim Elo starts from official Elo at patch release. A scrim counts when both teams field at least four core players.</p>
  </aside>;
}
