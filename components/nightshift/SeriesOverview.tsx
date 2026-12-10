'use client';

import {ChevronRight, Crown, ExternalLink} from 'lucide-react';
import {useEffect, useState, type CSSProperties} from 'react';
import {inventoryAt} from '@/lib/deadlock.mjs';
import type {ShopItem} from './ItemTimeline';
import {MatchItemGrid} from './MatchCard';
import {heroMinimapIcon, heroPortrait} from '@/lib/hero-portraits';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import {EventTierBadge, RegionBadge} from './ArchiveBadges';
import {eventLinks} from '@/lib/event-links';
import {tournamentLogo} from '@/lib/tournament';
import Dialog from './Dialog';
import {MvpPortraitFire} from './MvpFire';
import {TeamLogo, TeamName} from './TeamIdentity';
import PlayerNameLink, {playerProfileHref} from './PlayerNameLink';
import {
  draftHeroCatalog, finalSouls, gameCountLabel, getSeriesDetails, missingGameText, patrons, teamIndex,
  type MatchSummary, type MissingGame, type SeriesPlayer,
} from './SeriesCard';

/** The game of a series being played now (live match popup): its card is outlined in red and says so. */
export type SeriesLiveGame = {
  /** The id of the game in matches that is live. */
  id: string;
  /** Game clock, or "Paused". */
  clock: string;
  /** Once the game has ended, before the archive has it. */
  ended: boolean;
  watchUrl?: string;
  /** Shown on the card until the game's stats arrive. */
  waiting?: string;
};

/* Liquipedia's hand-entered details that disagreed with the replay; the card shows the replay. */
const discrepancyText: Record<string, string> = {
  draft: 'picks', sides: 'sides', length: 'game length',
};
function discrepancyNote(game: MatchSummary) {
  const fields = (game.event.liquipedia?.discrepancies ?? []).map(kind => discrepancyText[kind]).filter(Boolean);
  if (!fields.length) return null;
  const list = fields.length > 1 ? `${fields.slice(0, -1).join(', ')} and ${fields.at(-1)}` : fields[0];
  return `Liquipedia’s ${list} differ from the replay. This card shows the replay.`;
}

/* A game the bracket records with no replay here: who won it, and why it can't be opened. */
function MissingGameCard({game, teams}: {game: MissingGame; teams: string[]}) {
  const winner = teams[game.winner];
  const advantage = game.reason === 'advantage';
  return <article className="series-game series-game-missing" aria-label={`Game ${game.game}, ${winner} ${advantage ? 'awarded' : 'wins'}, not archived`}>
    <span className="series-game-head">
      <strong>Game {game.game}</strong>
      <span className="series-game-time">{advantage ? 'Advantage' : 'Not archived'}</span>
    </span>
    <span className="series-game-missing-body">
      <span className="series-side-team">
        <TeamLogo team={winner}/>
        <span className="series-side-name"><strong>{winner}</strong><ResultPlate won/></span>
      </span>
      <span className="series-game-missing-reason">{missingGameText[game.reason]}</span>
    </span>
  </article>;
}

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const value = (count: number | null, format = number) => count === null ? '—' : format.format(count);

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

/* Same as the match cards: each portrait leans left or right at random when its card is hovered. */
function assignPortraitMotion(portrait: HTMLImageElement | null) {
  if (portrait && !portrait.dataset.motion) portrait.dataset.motion = Math.random() < 0.5 ? 'slide-left' : 'slide-right';
}

/** The tilted Victory / Defeat plate from the match cards. */
export function ResultPlate({won}: {won: boolean}) {
  return <span className="series-plate" data-won={won}>{won ? 'Victory' : 'Defeat'}</span>;
}

export function Games({games, missing, teams, onOpenGame, live}: {
  games: MatchSummary[];
  missing: MissingGame[];
  teams: string[];
  onOpenGame: (match: MatchSummary) => void;
  live?: SeriesLiveGame;
}) {
  // Archived and missing games together, in game order.
  const entries = [
    ...games.map(game => ({number: game.event.game ?? 1, game, missing: undefined})),
    ...missing.map(entry => ({number: entry.game, game: undefined, missing: entry})),
  ].sort((a, b) => a.number - b.number);
  return <section className="series-section" aria-labelledby="series-games-title">
    <h3 id="series-games-title" className="sr-only">Games</h3>
    <div className="series-game-cards">
      {entries.map(({game, missing: absent}) => {
        if (!game) return <MissingGameCard key={`missing-${absent!.game}`} game={absent!} teams={teams}/>;
        const note = discrepancyNote(game);
        const lineups = teams.map((name, i) => {
          const teamSlot = teamIndex(game, name, i);
          const players = game.players.filter(player => player.team === teamSlot);
          const draft = game.event.draft?.teams.find(team => team.name === name);
          const pickOrder = draft?.picks;
          if (pickOrder) {
            const position = new Map(pickOrder.map((heroId, index) => [heroId, index]));
            players.sort((a, b) => (position.get(a.heroId ?? 0) ?? 99) - (position.get(b.heroId ?? 0) ?? 99));
          }
          const side = draft?.side ?? (teamSlot === 0 ? 'amber' : 'sapphire');
          return {name, players, side, bans: draft?.bans, firstRoundBans: draft?.firstRoundBans, souls: finalSouls(players), won: game.winner === teamSlot};
        });
        const winner = lineups.find(team => team.won)?.name;
        const high = Math.max(lineups[0].souls ?? 0, lineups[1].souls ?? 0);
        const low = Math.min(lineups[0].souls ?? 0, lineups[1].souls ?? 0);
        const lead = low > 0 && high > low ? `+${((high - low) / low * 100).toFixed(1)}%` : null;
        const summary = lineups.map(team => `${team.name}${team.souls === null ? ', souls unavailable' : ` ${number.format(team.souls)} souls`}`).join(', ');
        const duration = `${Math.floor(game.duration / 60)}:${String(game.duration % 60).padStart(2, '0')}`;
        const playing = live?.id === game.id ? live : undefined;
        return <button
          key={game.id}
          className={playing ? 'series-game series-game-live' : 'series-game'}
          data-phase={playing ? (playing.ended ? 'ended' : 'live') : undefined}
          data-winner={lineups.findIndex(team => team.won) >= 0 && game.winner !== null ? lineups.findIndex(team => team.won) : undefined}
          aria-label={playing ? `Game ${game.event.game ?? 1}, ${playing.ended ? 'just ended' : 'being played now'}, ${summary}, ${playing.clock}`
            : `Game ${game.event.game ?? 1}, ${summary}, ${winner ? winner + ' wins' : 'no winner'}, ${duration}`}
          aria-description={[
            ...lineups.map(team => [
              `${team.name}, ${patrons[team.side]}`,
              `Heroes: ${team.players.map(player => player.hero).join(', ')}`,
              team.bans ? `Bans: ${team.bans.map(id => draftHeroCatalog[id]?.name ?? `Hero ${id}`).join(', ')}` : 'Bans unavailable',
            ].join('. ')),
            ...(lead ? [`${lineups.find(team => team.souls === high)?.name} soul lead ${lead}`] : []),
          ].join('. ')}
          aria-haspopup="dialog"
          onClick={() => onOpenGame(game)}
        >
          <span className="series-game-head">
            <strong>Game {game.event.game ?? 1}</strong>
            {playing && (playing.ended ? <span className="event-status">Final</span> : <span className="upcoming-live">Currently live</span>)}
            <span className="series-game-time">{playing ? playing.clock : duration}</span>
            <span className="series-game-open">{playing ? 'Live scoreboard' : 'Match stats'}<ChevronRight size={15} aria-hidden="true"/></span>
          </span>
          <span className="series-game-box">
          <span className="series-game-sides">
            {lineups.map((team, index) => <span className="series-side" data-side={index} key={team.name}
              data-won={game.winner === null ? undefined : team.won}>
              <span className="series-side-team">
                <TeamLogo team={team.name}/>
                <span className="series-side-name">
                  <strong>{team.name}</strong>
                  {game.winner !== null && <ResultPlate won={team.won}/>}
                </span>
              </span>
              {/* Patron wordmark for the side this team played, over the team's souls; the richer team's
                  total takes the stat-leader colour and shows its lead underneath. */}
              <span className="series-side-souls" data-lead={(lead && team.souls === high) || undefined}>
                <span className={`series-patron-logo ${team.side}`} role="img" aria-label={patrons[team.side]} title={patrons[team.side]}/>
                <span className="series-side-total" title="Final team souls (net worth)">
                  <span className="match-souls-icon" aria-hidden="true"/>
                  <strong>{team.souls === null ? '—' : number.format(team.souls)}</strong>
                </span>
                {lead && team.souls === high && <small title="Soul lead relative to the other team’s total">{lead}</small>}
              </span>
              <span className="series-side-heroes" role="group" aria-label={`${team.name} heroes played`}>
                {team.players.map((player, i) => <span key={player.slot ?? i} title={player.hero}>
                  {player.image ? <img src={heroMinimapIcon(player.heroId, player.image)} alt={player.hero}/> : <span aria-label={player.hero}>{player.hero.slice(0, 2)}</span>}
                </span>)}
              </span>
              {!playing && <span className="series-side-bans">
                <span>Bans</span>
                {team.bans === undefined || team.bans === null ? <span>Unavailable</span> :
                 team.bans.length === 0 ? <span>None</span> :
                 team.bans.map((id, banIndex) => {
                   const hero = draftHeroCatalog[id];
                   const phase = team.firstRoundBans?.includes(id) ? 'First-round ban' : 'Ban';
                   return <span className="series-ban" key={`${id}-${banIndex}`} title={`${hero?.name ?? `Hero ${id}`} · ${phase}`}>
                     {hero?.image ? <img src={heroMinimapIcon(id, hero.image)} alt={hero.name}/> : String(id)}
                   </span>;
                 })}
              </span>}
            </span>)}
          </span>
          </span>
          {note && <span className="series-game-note">{note}</span>}
        {playing?.waiting && !game.players.length && <span className="series-game-note">{playing.waiting}</span>}
        </button>;
      })}
    </div>
  </section>;
}

/* Each team's players and the hero they played in each game (one minimap icon per game, in game order). */
function Players({games, teams}: {games: MatchSummary[]; teams: string[]}) {
  return <>
    {teams.map((team, index) => {
      const grouped = new Map<string, (SeriesPlayer | undefined)[]>();
      teamGames(games, team, index).forEach((roster, gameIndex) => {
        for (const player of roster) {
          const key = player.accountId ? String(primaryAccount(player.accountId)) : player.name;
          const entries = grouped.get(key) ?? Array<SeriesPlayer | undefined>(games.length).fill(undefined);
          entries[gameIndex] = player;
          grouped.set(key, entries);
        }
      });
      const first = (entries: (SeriesPlayer | undefined)[]) => entries.find(Boolean)!;
      const rows = [...grouped.values()].sort((a, b) =>
        primaryPlayerName(first(a).accountId, first(a).name).localeCompare(primaryPlayerName(first(b).accountId, first(b).name))
      );

      return <section className="series-team-panel profile-panel" key={team} aria-label={`${team} players`}>
        <h3><TeamName name={team} logo/></h3>
        <table aria-label={`${team} heroes played`}>
          <thead><tr>
            <th scope="col">Player</th>
            {games.map(game => <th scope="col" key={game.id}><abbr title={`Game ${game.event.game ?? 1}`}>G{game.event.game ?? 1}</abbr></th>)}
          </tr></thead>
          <tbody>{rows.map(entries => {
            const player = first(entries);
            const mvps = entries.filter(entry => entry?.mvp).length;
            // The row (outside the name link) opens the player's profile on this series' games, and on their
            // hero when they played just one.
            const profile = playerProfileHref(player.accountId);
            const played = entries.flatMap((entry, gameIndex) => entry ? [games[gameIndex]] : []);
            const heroIds = new Set(entries.flatMap(entry => entry ? [entry.heroId] : []));
            const query = new URLSearchParams({type: 'pro'});
            if (heroIds.size === 1) query.set('hero', String([...heroIds][0]));
            for (const game of played) query.append('match', game.id);
            return <tr key={player.accountId ?? player.name} data-opens={profile ? true : undefined}
              title={profile ? `${primaryPlayerName(player.accountId, player.name)}'s profile: this series` : undefined}
              onClick={profile ? event => {
                if ((event.target as Element).closest('a')) return;
                window.location.assign(`${profile}?${query}`);
              } : undefined}>
              <th scope="row">
                <span className="series-player-name"><PlayerNameLink accountId={player.accountId} name={player.name}/></span>
                {mvps > 0 && <span className="series-mvp-mark" title={`Game MVP${mvps > 1 ? ` in ${mvps} games` : ''}`}>
                  <Crown size={12} aria-hidden="true"/>{mvps > 1 && mvps}<span className="sr-only"> Game MVP</span>
                </span>}
              </th>
              {entries.map((entry, gameIndex) => <td key={games[gameIndex].id}>
                {!entry ? <span className="series-hero-none" title="Did not play">—</span>
                  : entry.image ? <img className="series-hero-icon" src={heroMinimapIcon(entry.heroId, entry.image)} alt={entry.hero} title={entry.hero} loading="lazy"/>
                  : entry.hero}
              </td>)}
            </tr>;
          })}</tbody>
        </table>
      </section>;
    })}
  </>;
}

/* The MVP's final items, read from the game's saved detail file (the one the match stats open). Empty
   slots hold the space while it loads; nothing is shown when the file or the player's build is missing. */
function MvpItems({game, player}: {game: MatchSummary; player: SeriesPlayer}) {
  const url = game.detailUrl;
  const [items, setItems] = useState<ShopItem[] | null | undefined>(url ? undefined : null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    fetch(url, {signal: controller.signal})
      .then(response => response.ok
        ? response.json() as Promise<{players?: {slot?: number; accountId?: number | null; purchases?: ShopItem[]}[]}>
        : Promise.reject(new Error(`HTTP ${response.status}`)))
      .then(detail => {
        const found = detail.players?.find(entry => player.slot !== undefined ? entry.slot === player.slot : entry.accountId === player.accountId);
        setItems(found?.purchases ? inventoryAt(found, game.duration) : null);
      })
      .catch(() => { if (!controller.signal.aborted) setItems(null); });
    return () => controller.abort();
  }, [url, player.slot, player.accountId, game.duration]);
  if (items === null) return null;
  return <div className="series-mvp-items" aria-busy={items === undefined || undefined}><MatchItemGrid items={items ?? []}/></div>;
}

/* The most valuable player of each game, with their line from that game. */
function GameMvps({games, teams, onOpenGame}: {
  games: MatchSummary[];
  teams: string[];
  onOpenGame: (match: MatchSummary) => void;
}) {
  const mvps = games.flatMap(game => {
    const player = game.players.find(entry => entry.mvp);
    if (!player) return [];
    // The same result portrait the MVP match cards use (the hero's victory pose when their team won).
    const portrait = player.image ? heroPortrait(player.heroId, player.image, game.winner === null ? null : game.winner === player.team) : null;
    return [{game, player, portrait, team: teams.find((name, index) => teamIndex(game, name, index) === player.team)}];
  });
  if (!mvps.length) return null;

  return <section className="series-section" aria-labelledby="series-mvps-title">
    <header className="series-section-head"><h3 id="series-mvps-title">{mvps.length === 1 ? 'Game MVP' : 'Game MVPs'}</h3></header>
    <ul className="series-mvp-cards" data-single={mvps.length === 1 || undefined}>
      {mvps.map(({game, player, portrait, team}) => <li className="series-mvp" key={game.id}>
        {/* The whole card opens the game; the player's name stays its own link above it. */}
        <button className="series-mvp-open" aria-haspopup="dialog" onClick={() => onOpenGame(game)}
          aria-label={`Game ${game.event.game ?? 1} MVP, ${primaryPlayerName(player.accountId, player.name)} on ${player.hero}: open match stats`}/>
        <span className="series-mvp-art" aria-hidden="true">
          <MvpPortraitFire seed={`series:${game.id}:${player.accountId ?? player.name}`}/>
          {portrait && <img ref={assignPortraitMotion} className="match-card-portrait" src={portrait.src} alt=""
            style={{'--portrait-size': portrait.scale} as CSSProperties}/>}
        </span>
        <div className="series-mvp-who">
          <span className="series-mvp-game">
            Game {game.event.game ?? 1}
            <span className="match-card-mvp match-card-mvp-tag">MVP</span>
          </span>
          <strong><PlayerNameLink accountId={player.accountId} name={player.name}/></strong>
          <span className="series-mvp-meta">{player.hero}{team && <> · {team}</>}</span>
        </div>
        {/* The match card's four stats in a two-by-two block: K/D/A over souls, Dmg, Obj dmg and Healing. */}
        <dl className="series-mvp-stats">
          <div className="series-mvp-kda">
            <dt className="sr-only">K / D / A</dt>
            <dd>{value(player.kills)} <span>/</span> <b className="series-mvp-deaths">{value(player.deaths ?? null)}</b> <span>/</span> {value(player.assists ?? null)}</dd>
            <dt className="sr-only">Net worth</dt>
            <dd className="series-mvp-souls"><span className="match-souls-icon" aria-hidden="true"/>{value(player.netWorth ?? null, compact)}</dd>
          </div>
          <div><dt>Dmg</dt><dd>{value(player.damage ?? null, compact)}</dd></div>
          <div><dt>Obj dmg</dt><dd>{value(player.objectiveDamage ?? null, compact)}</dd></div>
          <div><dt>Healing</dt><dd>{value(player.healing ?? null, compact)}</dd></div>
        </dl>
        {/* A lone MVP card has the room for the match card's item grid on its right. */}
        {mvps.length === 1 && <MvpItems game={game} player={player}/>}
      </li>)}
    </ul>
  </section>;
}

export function SeriesOverview({matches, onOpenGame, live}: {
  matches: MatchSummary[];
  onOpenGame: (match: MatchSummary) => void;
  /** The game being played, when the series is under way. */
  live?: SeriesLiveGame;
}) {
  const {games, teams, wins, region, stage, series, missingGames, missing, advantages} = getSeriesDetails(matches);
  const event = games[0].event;
  const eventLink = eventLinks(games.map(game => game.event))[0];
  const eventLogo = tournamentLogo(event.name);
  // The series's picks and bans open in Draft Stats, filtered to this series, when Liquipedia lists its drafts.
  const drafted = games.some(game => game.event.draft?.teams?.some(team => team.picks?.length));
  const totalDuration = games.reduce((seconds, game) => seconds + game.duration, 0);
  const leader = wins[0] === wins[1] ? null : wins[0] > wins[1] ? 0 : 1;
  // While the series is being played there is no winner yet: no Victory / Defeat, only the leading score lit.
  const decided = live ? null : leader;
  const team = (index: number) => <div className="series-banner-team" data-side={index}>
    <TeamLogo team={teams[index]}/>
    <span className="series-banner-name">
      <TeamName name={teams[index]}/>
      {decided !== null && <ResultPlate won={decided === index}/>}
    </span>
  </div>;

  return <>
    <header className="series-banner" data-leader={decided ?? undefined}>
      <p className="series-banner-event">
        {eventLink
          ? <a className="series-banner-event-name" href={eventLink.href} target="_self">
            {eventLogo && <img src={eventLogo} alt="" width={22} height={22}/>}<strong>{event.name}</strong>
          </a>
          : <span className="series-banner-event-name">{eventLogo && <img src={eventLogo} alt="" width={22} height={22}/>}<strong>{event.name}</strong></span>}
        <EventTierBadge tier={event.tier}/>
        <RegionBadge region={region}/>
        <span>{stage}</span>
      </p>
      <h2 className="sr-only">{teams[0]} vs {teams[1]}</h2>
      <div className="series-banner-matchup">
        {team(0)}
        <strong className="series-banner-score" aria-hidden="true">
          <span data-lead={leader === 0 || undefined}>{wins[0]}</span><small>–</small><span data-lead={leader === 1 || undefined}>{wins[1]}</span>
        </strong>
        {team(1)}
      </div>
      <p className="series-banner-facts">
        <span className="sr-only">Series score {wins[0]} to {wins[1]}. </span>
        {series && <span>Best of {series.bestOf}</span>}
        <span>{gameCountLabel(games.length, missingGames, advantages)}</span>
        {!missingGames && !live && <span>{durationLabel(totalDuration)} played</span>}
        {event.liquipedia?.patch && <span>Patch {event.liquipedia.patch}</span>}
        {live && !live.ended && <span className="series-banner-live">Game {games.find(game => game.id === live.id)?.event.game ?? games.length} live</span>}
        {live?.watchUrl && <a className="series-banner-watch" href={live.watchUrl} target="_blank" rel="noreferrer">Watch on YouTube<ExternalLink size={12} aria-hidden="true"/></a>}
      </p>
    </header>
    <div className="series-columns">
      <div className="series-main">
        <Games games={games} missing={missing} teams={teams} onOpenGame={onOpenGame} live={live}/>
        <GameMvps games={games} teams={teams} onOpenGame={onOpenGame}/>
        {drafted && <a className="series-draft-link" href={`/pro/drafts?series=${encodeURIComponent(series?.id ?? games[0].id)}`} target="_self">
          <span><strong>Hero draft</strong><small>Picks and bans for this series in Draft Stats</small></span>
          <span className="series-draft-link-action">Draft stats<ChevronRight size={15} aria-hidden="true"/></span>
        </a>}
      </div>
      <aside className="series-side-column" aria-label="Series players">
        <Players games={games} teams={teams}/>
      </aside>
    </div>
    {series && <footer className="series-credit">
      <a className="series-source-link" href={series.sourceUrl} target="_blank" rel="noreferrer">
        {series.sourceUrl.includes('liquipedia.net/') ? 'Liquipedia bracket' : 'Event bracket'} <ExternalLink size={12} aria-hidden="true"/>
      </a> · Match stats from <a href="https://api.deadlock-api.com/docs" target="_blank" rel="noreferrer">Deadlock API</a>
    </footer>}
  </>;
}

export function SeriesDialog({matches, onClose, onOpenGame}: {
  matches: MatchSummary[];
  onClose: () => void;
  onOpenGame: (match: MatchSummary) => void;
}) {
  return <Dialog label="Series" title="Series overview" className="series-dialog" onClose={onClose}>
    <SeriesOverview matches={matches} onOpenGame={onOpenGame}/>
  </Dialog>;
}
