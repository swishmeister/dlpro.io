import {Trophy} from 'lucide-react';
import type {NightShiftStanding, ScrimStanding} from '@/lib/night-shift-standings';
import {minimumProSeries} from '@/lib/team-elo.mjs';
import {TeamName} from './TeamIdentity';

const points = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const signed = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0, signDisplay: 'exceptZero'});

type TeamRow = {name: string; rating: number; wins: number; losses: number; change?: number};
function Table({teams, form = false}: {
  teams: TeamRow[];
  form?: boolean;
}) {
  return <table className="team-rating-table" aria-label={form ? 'Seven-day scrim rankings' : 'Tournament Elo rankings'}>
    <thead><tr>
      <th scope="col">#</th>
      <th scope="col">Team</th>
      <th scope="col">W–L</th>
      {!form && <th scope="col">Series</th>}
      <th scope="col">Elo</th>
      {form && <th scope="col">7d</th>}
    </tr></thead>
    <tbody>{teams.map((team, index) => <tr key={team.name}>
      <td>{index + 1}</td>
      <th scope="row"><TeamName name={team.name} logo/></th>
      <td>{team.wins}–{team.losses}</td>{!form && <td>{team.wins + team.losses}</td>}<td>{points.format(team.rating)}</td>
      {form && <td data-trend={Math.sign(Math.round(team.change ?? 0))}>{signed.format(Math.round(team.change ?? 0))}</td>}
    </tr>)}</tbody>
  </table>;
}

export function NightShiftRankings({standings}: {standings: NightShiftStanding[]}) {
  return <aside className="team-ranking-sidebar" aria-label="Night Shift standings">
    {standings.map(({region, champion, teams}) => <section className="team-ranking-panel" key={region}
      aria-labelledby={`standings-${region}`}>
      <h2 id={`standings-${region}`}>{region} Pro rankings</h2>
      {champion ? <div className="champion-summary gold-banner">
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
      {rated > 0
        ? <><p className="team-ranking-note">Last 7 days · {rated} rated {rated === 1 ? 'scrim' : 'scrims'}</p>
          <Table teams={teams} form/></>
        : <p className="team-ranking-note">No rated scrims in the last 7 days.</p>}
    </section>)}
    <p className="team-ranking-note">Ranked by 7-day Elo change from official ratings. Both teams need four core players.</p>
  </aside>;
}
