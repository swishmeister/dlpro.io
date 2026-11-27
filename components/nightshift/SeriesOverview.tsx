import {useState} from 'react';
import {X} from 'lucide-react';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import Dialog from './Dialog';
import {TeamName} from './TeamIdentity';
import PlayerNameLink from './PlayerNameLink';
import {
  draftHeroCatalog, getSeriesDetails, SeriesGames, teamIndex,
  type MatchSummary, type SeriesPlayer,
} from './SeriesCard';

type Stat = 'kills' | 'deaths' | 'assists' | 'damage';
const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const value = (count: number | null, format = number) => count === null ? '—' : format.format(count);

function statTotal(players: SeriesPlayer[], stat: Stat) {
  let total = 0;
  for (const player of players) {
    const amount = player[stat];
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
    total += amount;
  }
  return players.length ? total : null;
}

function teamGames(games: MatchSummary[], name: string, index: number) {
  return games.map(game => {
    const side = teamIndex(game, name, index);
    return game.players.filter(player => player.team === side);
  });
}

function durationLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

function Players({games, teams}: {games: MatchSummary[]; teams: string[]}) {
  return <section className="series-player-groups" aria-labelledby="series-players-title">
    <h3 id="series-players-title">Series players</h3>
    {teams.map((team, index) => {
      const grouped = new Map<string, SeriesPlayer[]>();
      for (const roster of teamGames(games, team, index)) {
        for (const player of roster) {
          const key = player.accountId ? String(primaryAccount(player.accountId)) : player.name;
          const entries = grouped.get(key) ?? [];
          entries.push(player);
          grouped.set(key, entries);
        }
      }
      const rows = [...grouped.entries()].sort(([, [a]], [, [b]]) =>
        primaryPlayerName(a.accountId, a.name).localeCompare(primaryPlayerName(b.accountId, b.name))
      );

      return <section className="series-player-group" data-team={index} key={team}>
        <h4><TeamName name={team} logo/></h4>
        <div className="scoreboard-scroll">
          <table aria-label={`${team} player totals`}>
            <thead><tr><th scope="col">Player</th><th scope="col">K / D / A</th><th scope="col">Hero damage</th><th scope="col">Heroes played</th></tr></thead>
            <tbody>{rows.map(([key, entries]) => {
              const player = entries[0];
              const heroes = [...new Map(entries.map(entry => [entry.hero, entry])).values()];
              return <tr key={key}>
                <th scope="row"><PlayerNameLink accountId={player.accountId} name={player.name}/></th>
                <td className="kda">{(['kills', 'deaths', 'assists'] as const).map(stat => value(statTotal(entries, stat))).join(' / ')}</td>
                <td>{value(statTotal(entries, 'damage'), compact)}</td>
                <td><div className="series-hero-list">{heroes.map(hero => <span key={hero.hero} title={hero.hero}>
                  {hero.image && <img src={hero.image} alt={hero.hero} loading="lazy"/>}
                  {!hero.image && hero.hero}
                </span>)}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>;
    })}
  </section>;
}

const priorityLabels = {
  pick: 'Pick',
  ban: 'Ban',
  'first-ban': 'First-round ban',
} as const;
type PriorityKind = keyof typeof priorityLabels;
type DraftDot = {kind: PriorityKind; label: string};
type PriorityHero = {id: number; dots: DraftDot[]};

function Draft({games, teams}: {games: MatchSummary[]; teams: string[]}) {
  const [team, setTeam] = useState('');
  const selected = team ? [team] : teams;
  const priority = new Map<number, PriorityHero>();
  let pickGames = 0;
  let banGames = 0;
  let firstBanGames = 0;

  for (const game of games) {
    const draft = selected.map(name => game.event.draft?.teams.find(row => row.name === name));
    if (draft.every(row => Array.isArray(row?.picks))) pickGames++;
    if (draft.every(row => Array.isArray(row?.bans))) banGames++;
    if (draft.every(row => Array.isArray(row?.firstRoundBans))) firstBanGames++;

    for (const teamDraft of draft) {
      if (!teamDraft) continue;
      for (const kind of ['ban', 'pick'] as const) {
        const heroes = kind === 'ban' ? teamDraft.bans : teamDraft.picks;
        for (const id of heroes ?? []) {
          const hero = priority.get(id) ?? {id, dots: []};
          const marked = kind === 'ban' && teamDraft.firstRoundBans?.includes(id) ? 'first-ban' : kind;
          const label = `Game ${game.event.game ?? 1} · ${teamDraft.name} · ${priorityLabels[marked]}`;
          hero.dots.push({kind: marked, label});
          priority.set(id, hero);
        }
      }
    }
  }

  const byPresence = new Map<number, PriorityHero[]>();
  for (const hero of priority.values()) {
    const size = hero.dots.length;
    const group = byPresence.get(size) ?? [];
    group.push(hero);
    byPresence.set(size, group);
  }

  return <section className="series-draft">
    <div className="series-draft-controls">
      <div>
        <h3>Hero priority</h3>
        <p className="muted">One dot per pick or ban.</p>
      </div>
      <label className="draft-team-label">Team
        <select value={team} onChange={event => setTeam(event.target.value)}>
          <option value="">Both teams</option>
          {teams.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
    </div>
    {!priority.size ? <p className="empty-state">No Liquipedia draft data is linked for these games.</p> : <>
      <ul className="priority-legend" aria-label="Draft dot legend">
        {(Object.keys(priorityLabels) as PriorityKind[]).map(kind => <li key={kind}>
          <i className={`priority-dot ${kind}`} aria-hidden="true"/>
          {priorityLabels[kind]}
        </li>)}
      </ul>
      {firstBanGames !== games.length &&
        <p className="priority-note">First-round ban coverage: {firstBanGames} of {games.length} games.</p>}
      {(pickGames !== games.length || banGames !== games.length) &&
        <p className="priority-note">Liquipedia coverage: picks for {pickGames} of {games.length} games · bans for {banGames} of {games.length}.</p>}
      <ol className="priority-board" aria-label="Heroes grouped by draft appearances">
        {[...byPresence.entries()].sort(([a], [b]) => b - a).map(([count, heroes]) =>
          <li className="priority-row" key={count}>
            <strong className="priority-count" aria-label={`${count} draft appearances`}>{count}</strong>
            <ul className="priority-heroes">{heroes.sort((a, b) =>
              (draftHeroCatalog[a.id]?.name ?? '').localeCompare(draftHeroCatalog[b.id]?.name ?? '')
            ).map(({id, dots}) => {
              const hero = draftHeroCatalog[id];
              const name = hero?.name ?? `Hero ${id}`;
              const picks = dots.filter(dot => dot.kind.endsWith('pick')).length;
              const bans = dots.length - picks;
              return <li className="priority-hero" key={id} aria-label={`${name}, ${picks} picks, ${bans} bans`} title={`${name} · ${picks} picks · ${bans} bans`}>
                {hero?.image && <img src={hero.image} alt="" loading="lazy"/>}
                <div className="priority-hero-detail">
                  <strong>{name}</strong>
                  <div className="priority-dots">
                    {dots.map(({kind, label}, index) => <i className={`priority-dot ${kind}`} key={index} title={label} role="img" aria-label={label}/>)}
                  </div>
                </div>
              </li>;
            })}</ul>
          </li>
        )}
      </ol>
    </>}
  </section>;
}

function SeriesOverview({matches, onOpenGame}: {
  matches: MatchSummary[];
  onOpenGame: (match: MatchSummary) => void;
}) {
  const {games, teams, wins, region, stage, series, missingGames} = getSeriesDetails(matches);
  const event = games[0].event;
  const totalDuration = games.reduce((seconds, game) => seconds + game.duration, 0);

  return <>
    <header className="series-dialog-heading" data-winner={wins[0] > wins[1] ? 0 : wins[1] > wins[0] ? 1 : undefined}>
      <p className="eyebrow">{event.name} · {region} {stage}</p>
      <h2 className="sr-only">{teams[0]} vs {teams[1]}</h2>
      <div className="series-dialog-matchup" aria-hidden="true">
        <span><TeamName name={teams[0]} logo/></span>
        <strong>{wins[0]}<small>–</small>{wins[1]}</strong>
        <span><TeamName name={teams[1]} logo/></span>
      </div>
      <p className="series-dialog-result">
        <span className="sr-only">Series score {wins[0]} to {wins[1]}. </span>
        {series && <span>Best of {series.bestOf}</span>}
        <span>{missingGames
          ? `${games.length} of ${games.length + missingGames} games archived`
          : `${games.length} ${games.length === 1 ? 'game' : 'games'}`}</span>
        {!missingGames && <span>{durationLabel(totalDuration)} played</span>}
        {event.liquipedia?.patch && <span>Patch {event.liquipedia.patch}</span>}
      </p>
    </header>
    <div className="series-overview-body">
      <SeriesGames matches={games} onOpenGame={onOpenGame}/>
      <Players games={games} teams={teams}/>
      <Draft games={games} teams={teams}/>
    </div>
    {series && <footer className="series-data-credit">
      <span><a href={series.sourceUrl} target="_blank" rel="noreferrer">Event bracket</a> · Match stats from <a href="https://api.deadlock-api.com/docs" target="_blank" rel="noreferrer">Deadlock API</a></span>
    </footer>}
  </>;
}

export function SeriesDialog({matches, onClose, onOpenGame}: {
  matches: MatchSummary[];
  onClose: () => void;
  onOpenGame: (match: MatchSummary) => void;
}) {
  return <Dialog label="Series overview" className="series-dialog" onClose={onClose}>
    <button className="icon-button series-dialog-close" aria-label="Close series" onClick={onClose}><X size={22}/></button>
    <SeriesOverview matches={matches} onOpenGame={onOpenGame}/>
  </Dialog>;
}
