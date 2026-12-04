import {ChevronDown, Trophy} from 'lucide-react';
import {teamSlug} from '@/lib/team-brand';
import type {RankedTeam} from '@/lib/team-ranking-history';
import {NationalityFlags} from './ArchiveBadges';
import PlayerNameLink from './PlayerNameLink';
import {TeamLogo} from './TeamIdentity';

const points = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});

function Movement({movement, hasPrevious}: {movement: number | null; hasPrevious: boolean}) {
  if (!hasPrevious) return <span className="ranking-move" aria-hidden="true">–</span>;
  if (movement === null) return <span className="ranking-move" data-trend="new">New</span>;
  if (movement === 0) return <span className="ranking-move" title="No change since the previous ranking">–</span>;
  const label = `${movement > 0 ? 'Up' : 'Down'} ${Math.abs(movement)} since the previous ranking`;
  return <span className="ranking-move" data-trend={movement > 0 ? 'up' : 'down'} title={label} aria-label={label}>
    {movement > 0 ? `+${movement}` : movement}
  </span>;
}

function TeamHeading({team}: {team: RankedTeam}) {
  return <div className="ranking-team-heading">
    <span className="ranking-rank">#{team.rank}</span>
    <TeamLogo team={team.name}/>
    <span className="ranking-team-name">
      <strong>{team.name}</strong>
      <small>({points.format(team.rating)} Elo · {team.wins}–{team.losses})</small>
      {team.champion && <span className="ranking-champion" title="Reigning Night Shift champion"><Trophy size={12} aria-hidden="true"/>Champion</span>}
    </span>
  </div>;
}

/* As on HLTV, every team is a row that opens (the #1 starts open) to a tile per player and links to the
   team's profile and its ranking details. Closed, a row lists the lineup underneath the name. */
export default function TeamRankingList({teams, hasPrevious, detailsHref}: {
  teams: RankedTeam[]; hasPrevious: boolean; detailsHref: (team: string) => string;
}) {
  if (!teams.length) return <p className="empty-state">No team had played 5 rated series by this date.</p>;
  return <ol className="ranking-list">
    {teams.map((team, index) => <li key={team.name} className="ranking-row" data-leader={index === 0 || undefined}>
      <details open={index === 0 || undefined}>
        <summary className="ranking-row-top">
          <div>
            <TeamHeading team={team}/>
            {team.roster.length > 0 && <p className="ranking-lineup">{team.roster.map(player => player.name).join(' · ')}</p>}
          </div>
          <span className="ranking-row-end">
            <Movement movement={team.movement} hasPrevious={hasPrevious}/>
            <ChevronDown size={16} aria-hidden="true"/>
          </span>
        </summary>
        <div className="ranking-row-body">
          {team.roster.length > 0 && <ul className="ranking-players" aria-label={`${team.name} lineup`}>
            {team.roster.map(player => <li key={player.accountId ?? player.name} className="ranking-player">
              <span className="ranking-player-name">
                <NationalityFlags nationality={player.nationality}/>
                <PlayerNameLink accountId={player.accountId} name={player.name}/>
              </span>
            </li>)}
          </ul>}
          <div className="ranking-row-links">
            <a href={`/teams/${teamSlug(team.name)}`} target="_self">Team profile</a>
            <a href={detailsHref(team.name)} target="_self">Ranking details</a>
          </div>
        </div>
      </details>
    </li>)}
  </ol>;
}
