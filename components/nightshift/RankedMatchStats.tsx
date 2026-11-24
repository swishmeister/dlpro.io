import {useEffect, useId, useState} from 'react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {RankedScoreboard, RankedScoreboardPlayer} from '@/lib/ranked';
import {getMatchStatLeaders, leadingStatsFor} from '@/lib/match-leaders.mjs';
import {ItemTile} from './ItemTimeline';
import MatchStatNumber from './MatchStatNumber';
import PlayerNameLink from './PlayerNameLink';

const metrics = [
  {key: 'netWorth', label: 'Souls', name: 'Final souls'},
  {key: 'kills', label: 'K', name: 'Kills'},
  {key: 'deaths', label: 'D', name: 'Deaths'},
  {key: 'assists', label: 'A', name: 'Assists'},
  {key: 'damage', label: 'Hero dmg', name: 'Hero damage'},
  {key: 'objectiveDamage', label: 'Obj dmg', name: 'Objective damage'},
  {key: 'healing', label: 'Healing', name: 'Healing'},
] as const;
type Metric = typeof metrics[number]['key'];
const factions = ['Hidden King', 'Archmother'] as const;
const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});

function StatValue({value, leading, metric}: {value: number | null; leading?: boolean; metric?: Exclude<Metric, 'deaths'>}) {
  if (value === null) return <span aria-label="Unavailable">—</span>;
  return <MatchStatNumber leading={leading} metric={metric} title={number.format(value)}>{compact.format(value)}</MatchStatNumber>;
}

function teamTotal(players: RankedScoreboardPlayer[], key: Metric) {
  return players.every(player => player[key] !== null)
    ? players.reduce((total, player) => total + (player[key] ?? 0), 0)
    : null;
}

export default function RankedMatchStats({scoreboard, accountId, matchId, teamNames}: {
  scoreboard: RankedScoreboard;
  accountId: number;
  matchId?: string;
  teamNames?: [string, string];
}) {
  const id = useId();
  const [names, setNames] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!matchId) return;
    const controller = new AbortController();
    fetch(`/api/ranked/${matchId}?view=names`, {signal: controller.signal})
      .then(response => response.ok ? response.json() as Promise<Record<number, string>> : {})
      .then(setNames)
      .catch(() => {});
    return () => controller.abort();
  }, [matchId]);

  const teams = factions.map((faction, index) => ({
    index,
    name: teamNames?.[index] ?? faction,
    won: scoreboard.winner === null ? null : scoreboard.winner === index,
    players: scoreboard.players.filter(player => player.team === index).sort((a, b) => a.slot - b.slot),
  }));
  if (teams.some(team => !team.players.length)) return <p className="empty-state">A team lineup is missing from the match record.</p>;
  const leaders = getMatchStatLeaders(scoreboard.players);

  return <div className="team-scoreboards">
    {teams.sort((a, b) => Number(b.won) - Number(a.won)).map(team => {
      const title = `${id}-${team.index}`;
      return <section className="team-scoreboard" key={team.index} data-team={team.index} aria-labelledby={title}>
        <header className="team-scoreboard-header">
          <h3 id={title}>{team.name}</h3>
          {team.won !== null && <span className={`match-outcome ${team.won ? 'win' : 'loss'}`}>{team.won ? 'Victory' : 'Defeat'}</span>}
          <div className="team-scoreboard-totals"><StatValue value={teamTotal(team.players, 'netWorth')}/> souls <span>·</span> <StatValue value={teamTotal(team.players, 'kills')}/> kills</div>
        </header>
        <div className="team-scoreboard-scroll" tabIndex={0} role="region" aria-labelledby={title}>
          <table className="team-scoreboard-table" aria-labelledby={title}>
            <thead><tr>
              <th scope="col">Player</th>
              {metrics.map(({key, label, name}) => <th scope="col" key={key}><abbr title={name}>{label}</abbr></th>)}
              <th scope="col">Final items</th>
            </tr></thead>
            <tbody>{team.players.map(player => {
              const icon = heroMinimapIcon(player.heroId, player.image);
              const leadingStats = leadingStatsFor(player, leaders);
              return <tr key={player.slot} data-selected={player.accountId === accountId}>
                <th scope="row">
                  <div className="team-scoreboard-player">
                    {icon && <img className="team-scoreboard-icon" src={icon} alt="" loading="lazy"/>}
                    <span><PlayerNameLink accountId={player.accountId} name={names[player.accountId] || player.name}/>
                      <small>{player.hero}{player.mvp ? ' · MVP' : ''}</small>
                    </span>
                  </div>
                </th>
                {metrics.map(({key}) => <td key={key} data-metric={key}>
                  <StatValue value={player[key]} leading={key !== 'deaths' && leadingStats.includes(key)}
                    metric={key === 'deaths' ? undefined : key}/>
                </td>)}
                <td>{player.items?.length ? <div className="team-scoreboard-items">
                  {player.items.map(item => <ItemTile key={item.index} item={item} iconOnly/>)}
                </div> : <span className="muted">—</span>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>;
    })}
  </div>;
}
