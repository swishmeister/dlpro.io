import {Crown, Table2} from 'lucide-react';
import {useEffect, useId, useState, type CSSProperties} from 'react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {RankedScoreboard, RankedScoreboardPlayer} from '@/lib/ranked';
import {getMatchStatLeaders, leadingStatsFor} from '@/lib/match-leaders.mjs';
import {ItemTile} from './ItemTimeline';
import MatchStatNumber from './MatchStatNumber';
import PlayerNameLink from './PlayerNameLink';
import {primaryPlayerName} from '@/lib/player-accounts';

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
  // Split "38.2K" so the suffix can be dimmed like the game's `.demote` text.
  const [, amount, suffix] = /^(.*?\d)(\D*)$/.exec(compact.format(value)) ?? [, compact.format(value), ''];
  return <MatchStatNumber leading={leading} metric={metric} title={number.format(value)}>
    {amount}{suffix && <span className="match-stat-demote">{suffix}</span>}
  </MatchStatNumber>;
}

function teamTotal(players: RankedScoreboardPlayer[], key: Metric) {
  return players.every(player => player[key] !== null)
    ? players.reduce((total, player) => total + (player[key] ?? 0), 0)
    : null;
}

/** A round axis for the graph: the smallest 1 / 2 / 5 × 10ⁿ step that gives at most six intervals. */
function graphAxis(max: number) {
  if (max <= 0) return {top: 1, step: 1};
  const rough = max / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map(factor => factor * magnitude).find(candidate => candidate >= rough) ?? 10 * magnitude);
  return {top: Math.ceil(max / step) * step, step};
}

export default function RankedMatchStats({scoreboard, accountId, matchId, teamNames, onPlayer, showMvp = true, itemsLabel = 'Final items'}: {
  scoreboard: RankedScoreboard;
  /** Highlights this player's row. */
  accountId?: number;
  matchId?: string;
  teamNames?: [string, string];
  /** When set, a player's name (or anywhere on their row) opens their detailed stats. */
  onPlayer?: (slot: number) => void;
  /** Whether the MVP gets the badge and trophy beside their name. Ranked matches turn this off and show a small crown instead. */
  showMvp?: boolean;
  /** The items column's heading: a live game's items are the ones held now. */
  itemsLabel?: string;
}) {
  const id = useId();
  const [names, setNames] = useState<Record<number, string>>({});
  const [view, setView] = useState<'table' | 'graph'>('table');
  const [graphMetric, setGraphMetric] = useState<Metric>('damage');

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
  const playerName = (player: RankedScoreboardPlayer) => primaryPlayerName(player.accountId, names[player.accountId] || player.name);
  const opensPlayer = (player: RankedScoreboardPlayer) => onPlayer && ((event: {target: EventTarget}) => {
    // Leave links, buttons and item tiles to their own behaviour.
    if (!(event.target as HTMLElement).closest('a, button, .shop-tile')) onPlayer(player.slot);
  });

  /* Hero icon, name, hero and (for the MVP) the badge and the game's trophy: shared by the table and the graph. */
  const playerCell = (player: RankedScoreboardPlayer) => {
    const icon = heroMinimapIcon(player.heroId, player.image);
    const name = playerName(player);
    return <div className="team-scoreboard-player">
      {icon && <img className="team-scoreboard-icon" src={icon} alt="" loading="lazy"/>}
      <span>{onPlayer
        ? <button type="button" className="team-scoreboard-open" title={`${name} details`}
          onClick={() => onPlayer(player.slot)}>{name}</button>
        : <PlayerNameLink accountId={player.accountId} name={name}/>}
        <small>{player.hero}</small>
      </span>
      {/* The game's MVP trophy, at the right end of the name cell as on its post-game scoreboard. */}
      {/* Ranked matches mark the MVP with just the teal crown used in the pro series view. */}
      {!showMvp && player.mvp && <div className="team-scoreboard-crown" title="Most valuable player">
        <Crown size={14} aria-hidden="true"/><span className="sr-only">MVP</span>
      </div>}
      {showMvp && player.mvp && <div className="team-scoreboard-mvp" title="Most valuable player">
        <span className="match-card-mvp match-card-mvp-tag">MVP</span>
        <img src="/game/post-game/mvp-trophy.svg" width={41} height={52} alt=""/>
      </div>}
    </div>;
  };

  // The graph compares all twelve players on one scale, so both teams share an axis.
  const graph = metrics.find(metric => metric.key === graphMetric)!;
  const axis = graphAxis(Math.max(0, ...scoreboard.players.map(player => player[graphMetric] ?? 0)));

  return <div className="team-scoreboards" data-view={view}>
    {teams.sort((a, b) => Number(b.won) - Number(a.won)).map((team, order) => {
      const title = `${id}-${team.index}`;
      return <section className="team-scoreboard" key={team.index} data-team={team.index} aria-labelledby={title}>
        <header className="team-scoreboard-header">
          {/* The game's patron wordmark (Hidden King / Archmother), tinted with the team colour. */}
          <h3 id={title} className="team-scoreboard-title">
            <span className="team-scoreboard-patron" role="img" aria-label={factions[team.index]}/>
            {team.name !== factions[team.index] && <span className="team-scoreboard-team">{team.name}</span>}
          </h3>
          {team.won !== null && <span className="team-scoreboard-result" data-won={team.won}>
            {team.won ? 'Victorious' : 'Defeated'}
          </span>}
          {/* One switch for both scoreboards, in the first team's header beside its totals. */}
          {order === 0 && <button type="button" className="scoreboard-view-toggle" aria-pressed={view === 'graph'}
            onClick={() => setView(current => current === 'table' ? 'graph' : 'table')}>
            {view === 'table' ? <>Graph</> : <><Table2 size={14} aria-hidden="true"/>Table</>}
          </button>}
          <div className="team-scoreboard-totals"><StatValue value={teamTotal(team.players, 'netWorth')}/> souls <span>·</span> <StatValue value={teamTotal(team.players, 'kills')}/> kills</div>
        </header>
        {view === 'graph'
          /* One horizontal bar per player for the chosen stat, in the team colour, on the shared axis. */
          ? <div className="team-scoreboard-graph" role="list" aria-label={`${team.name} ${graph.name.toLowerCase()}`}
            style={{'--graph-tick': `${axis.step / axis.top * 100}%`} as CSSProperties}>
            {/* Header row: the table's stat columns, as buttons that pick the stat to graph. */}
            <div className="scoreboard-graph-head">
              <span/>
              <div className="scoreboard-graph-stats" role="group" aria-label="Stat to compare">
                {metrics.map(({key, label, name}) => <button type="button" key={key} aria-pressed={graphMetric === key} title={name}
                  onClick={() => setGraphMetric(key)}>{label}</button>)}
              </div>
            </div>
            {team.players.map(player => {
              const value = player[graphMetric];
              const leading = graphMetric !== 'deaths' && leadingStatsFor(player, leaders).includes(graphMetric);
              const label = `${playerName(player)} (${player.hero}): ${value === null ? 'unavailable' : number.format(value)} ${graph.name.toLowerCase()}`;
              return <div className="scoreboard-graph-row" role="listitem" key={player.slot} aria-label={label}
                data-selected={accountId != null && player.accountId === accountId}
                data-opens={onPlayer ? true : undefined} onClick={opensPlayer(player)}>
                {/* Hero icon only; the player's name is in the tooltip and the row's label. */}
                <div className="scoreboard-graph-icon" title={`${playerName(player)} · ${player.hero}`}>
                  <div className="team-scoreboard-player">
                    <img className="team-scoreboard-icon" src={heroMinimapIcon(player.heroId, player.image)} alt="" loading="lazy"/>
                  </div>
                </div>
                {/* Keyed by stat so the bars fill in again whenever a different stat is chosen. */}
                <div className="scoreboard-graph-track" title={label} key={graphMetric}>
                  {value !== null && <i className="scoreboard-graph-bar" style={{'--share': value / axis.top} as CSSProperties}/>}
                  <span className="scoreboard-graph-value">{value === null ? '—'
                    // The stat leader gets the table's starburst and rocking number.
                    : <MatchStatNumber leading={leading} metric={graphMetric === 'deaths' ? undefined : graphMetric}>{number.format(value)}</MatchStatNumber>}</span>
                </div>
              </div>;
            })}
          </div>
          : <div className="team-scoreboard-scroll" tabIndex={0} role="region" aria-labelledby={title}>
            <table className="team-scoreboard-table" aria-labelledby={title}>
              <thead><tr>
                <th scope="col">Player</th>
                {metrics.map(({key, label, name}) => <th scope="col" key={key}><abbr title={name}>{label}</abbr></th>)}
                <th scope="col">{itemsLabel}</th>
              </tr></thead>
              <tbody>{team.players.map(player => {
                const leadingStats = leadingStatsFor(player, leaders);
                return <tr key={player.slot} data-selected={accountId != null && player.accountId === accountId}
                  data-opens={onPlayer ? true : undefined} onClick={opensPlayer(player)}>
                  <th scope="row">{playerCell(player)}</th>
                  {metrics.map(({key}) => <td key={key} data-metric={key}>
                    <StatValue value={player[key]} leading={key !== 'deaths' && leadingStats.includes(key)}
                      metric={key === 'deaths' ? undefined : key}/>
                  </td>)}
                  <td>{player.items?.length ? <div className="team-scoreboard-items">
                    {player.items.map(item => <ItemTile key={item.index} item={item} iconOnly showEffects
                      boonPortrait={heroMinimapIcon(player.heroId, player.image)}/>)}
                  </div> : <span className="muted">—</span>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>}
      </section>;
    })}
  </div>;
}
