'use client';

import {ChevronRight, ExternalLink} from 'lucide-react';
import {useState, type ReactNode} from 'react';
import type {EventSeries} from '@/lib/events';
import type {LiveGame, LiveTeam} from '@/lib/live-match';
import type {OfficialMatch} from '@/lib/pro-archive';
import {accountId, assignSides, formatClock, gameTeams, itemIds} from '@/lib/live-stats.mjs';
import {items as itemCatalog} from '@/lib/data/catalog.json';
import {previewSpeed} from '@/lib/live-preview.mjs';
import type {RankedItem} from '@/lib/ranked';
import {EventTierBadge} from './ArchiveBadges';
import Dialog from './Dialog';
import RankedMatchStats from './RankedMatchStats';
import SavedMatchDialog, {type SavedMatch} from './SavedMatchDialog';
import {SeriesOverview} from './SeriesOverview';
import {TeamName} from './TeamIdentity';
import {pollSeconds, refreshSeconds, useLiveFeed, useSeriesGame, type Player} from './LiveMatch';
import {draftHeroCatalog} from './SeriesCard';

/* Series being played now, on the Upcoming tab: each opens a popup laid out like the series overview,
   with the game being played outlined in red and its scoreboard updating as the game goes. */

export type LiveListing = {
  series: Pick<EventSeries, 'id' | 'stage' | 'bestOf' | 'teams' | 'wins'>;
  event: {name: string; tier?: string; regions: string[]; href: string; /** Its Liquipedia page. */ url: string};
  teams: LiveTeam[];
  watchUrl: string;
  /** The series' games already in the archive. */
  games: OfficialMatch[];
  /** The game the stream watcher last reported. */
  game: LiveGame | null;
  /** A simulated game, to see the popup working when nothing is live. */
  test?: boolean;
};

const previewGame: LiveGame = {matchId: 0, broadcastUrl: null, seenAt: 0};

const heroIds = Object.keys(draftHeroCatalog).map(Number);
const heroOf = (player: Player) => draftHeroCatalog[player.hero];

/** A link (to the event's page, without JavaScript) that opens a live series' popup: the home page's
    featured match, for one. */
export function LiveSeriesLink({entry, className, children}: {entry: LiveListing; className?: string; children: ReactNode}) {
  const [open, setOpen] = useState(false);
  return <>
    <a className={className} href={entry.event.href} target="_self" aria-haspopup="dialog"
      onClick={event => { event.preventDefault(); setOpen(true); }}>{children}</a>
    {open && <LiveSeriesDialog entry={entry} onClose={() => setOpen(false)}/>}
  </>;
}

export default function LiveSeriesList({entries}: {entries: LiveListing[]}) {
  const [open, setOpen] = useState<LiveListing | null>(null);
  return <section className="live-series" aria-labelledby="live-series-title">
    <h3 id="live-series-title">Live matches</h3>
    <ol className="live-series-cards">
      {entries.map(entry => <li key={`${entry.test ? 'test' : 'live'}:${entry.series.id}`}>
        <LiveSeriesCard entry={entry} onOpen={() => setOpen(entry)}/>
      </li>)}
    </ol>
    {open && <LiveSeriesDialog entry={open} onClose={() => setOpen(null)}/>}
  </section>;
}

/** A series under way, as one of the Match Results series cards, outlined in red. */
function LiveSeriesCard({entry, onOpen}: {entry: LiveListing; onOpen: () => void}) {
  const {series, event, test} = entry;
  const region = event.regions[0];
  const gameNumber = series.wins[0] + series.wins[1] + 1;
  const leader = series.wins[0] === series.wins[1] ? null : series.wins[0] > series.wins[1] ? 0 : 1;
  const heading = `${series.teams[0]} vs ${series.teams[1]} · ${event.name} ${series.stage}`;
  return <article className="series-card live-series-card" aria-label={heading}>
    <button className="series-toggle match-row-open" aria-haspopup="dialog" onClick={onOpen}
      aria-label={`${heading}, live, series score ${series.wins[0]} to ${series.wins[1]}, game ${gameNumber} being played`}/>
    <span className="series-meta">
      <span className="upcoming-live">{test ? 'Test' : 'Live'}</span>
      {region && <b className={`region-tag ${region.toLowerCase()}`}>{region}</b>}
      <span className="series-event-name">{event.name}</span>
      <EventTierBadge tier={event.tier}/>
      <span>{series.stage}</span>
      <span className="series-format">Best of {series.bestOf}</span>
      <span className="series-game-count live-series-game">Game {gameNumber} live<ChevronRight size={17}/></span>
    </span>
    <span className="series-matchup">
      {series.teams.map((name, index) => <span key={name} className={`series-team series-team-${index}`}>
        <strong><TeamName name={name} logo/></strong>
      </span>)}
      <span className="series-score">
        <strong className={leader === 0 ? 'score-winner' : ''}>{series.wins[0]}</strong>
        <span>–</span>
        <strong className={leader === 1 ? 'score-winner' : ''}>{series.wins[1]}</strong>
      </span>
    </span>
  </article>;
}

/** Shop items by ID, for the items each player holds and for the simulated game's purchases. */
type CatalogItem = {name: string; type: string; shopable?: boolean; cost?: number; item_slot_type?: string;
  local_image?: string; shop_image_webp?: string; shop_image?: string; image_webp?: string; image?: string};
const catalog = itemCatalog as unknown as Record<string, CatalogItem>;
const shopItems = Object.entries(catalog).flatMap(([id, item]) =>
  item.type === 'upgrade' && item.shopable && item.cost && item.cost <= 6400 ? [{id: Number(id), cost: item.cost}] : []);

/** The items a player holds, as the scoreboard's item tiles take them. */
function heldItems(player: Player): RankedItem[] {
  return itemIds(player.upgrades).flatMap((id, index) => {
    const item = catalog[id];
    if (!item || item.type !== 'upgrade') return [];
    return [{id, index, name: item.name, time: 0, soldTime: null, flags: 0, slot: item.item_slot_type ?? 'unknown',
      image: item.local_image ?? item.shop_image_webp ?? item.shop_image ?? item.image_webp ?? item.image ?? ''}];
  });
}

type Feed = ReturnType<typeof useLiveFeed>;

/** The series overview popup for a series being played, following its live game. */
export function LiveSeriesDialog({entry, onClose}: {entry: LiveListing; onClose: () => void}) {
  const reported = useSeriesGame(entry.series.id, entry.game, !entry.test);
  const game = entry.test ? previewGame : reported;
  return game ? <LiveSeriesFeed key={game.matchId} entry={entry} game={game} onClose={onClose}/>
    : <LiveSeriesWindow entry={entry} onClose={onClose} game={null} feed={null}/>;
}

/** Follows one game; keyed by match, so the next game of the series starts fresh. */
function LiveSeriesFeed({entry, game, onClose}: {entry: LiveListing; game: LiveGame; onClose: () => void}) {
  const feed = useLiveFeed(game, entry.teams, heroIds, entry.test ? entry.series.id : undefined, shopItems);
  return <LiveSeriesWindow entry={entry} onClose={onClose} game={game} feed={feed}/>;
}

/* The series overview, as Match Results opens it, with the game being played as one more game card. Its
   card opens the live scoreboard in a window on top, as a finished game's card opens its match stats. */
function LiveSeriesWindow({entry, onClose, game, feed}: {
  entry: LiveListing; onClose: () => void; game: LiveGame | null; feed: Feed | null;
}) {
  const {series, event, teams, games, test} = entry;
  const [openGame, setOpenGame] = useState<SavedMatch | null>(null);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const players = feed?.players ?? [];
  const sides = assignSides(players, teams);
  // The in-game team (2 Amber, 3 Sapphire) each series team plays; Amber for the first when it can't be told.
  const inGame = (index: number) => sides[2] === index ? 2 : sides[3] === index ? 3 : index === 0 ? 2 : 3;
  const nameOn = (team: number) => teams[inGame(0) === team ? 0 : 1].name;
  const seconds = feed?.seconds ?? null;
  const clock = feed?.rules?.paused ? 'Paused' : formatClock(seconds);
  const ended = feed?.phase === 'ended';
  const winner = ended && feed?.rules?.winner && gameTeams.includes(feed.rules.winner) ? feed.rules.winner : null;
  const finished = series.wins[0] + series.wins[1];
  const gameNumber = finished + 1;
  // In a game record, Amber is team 0 and Sapphire team 1.
  const slotTeam = (player: Player) => player.team === 2 ? 0 : 1;
  const base = games[0]?.event;

  // The game being played, as a game of the series: the series overview draws its card, players and all.
  const liveId = `live:${series.id}`;
  const current: OfficialMatch = {
    id: liveId, duration: Math.floor(seconds ?? 0), winner: winner === null ? null : winner === 2 ? 0 : 1,
    startTime: game?.seenAt ?? 0, detailUrl: '',
    players: players.map((player, slot) => ({
      accountId: accountId(player.steamId), slot, team: slotTeam(player), name: player.name,
      hero: heroOf(player)?.name ?? `Hero ${player.hero}`, heroId: player.hero, image: heroOf(player)?.image,
      kills: player.kills, deaths: player.deaths, assists: player.assists, damage: player.damage, netWorth: player.souls,
      objectiveDamage: player.objective, healing: player.healing, mvp: false,
    })),
    event: {
      name: base?.name ?? event.name, tier: event.tier, region: base?.region ?? event.regions[0] ?? '', stage: base?.stage ?? series.stage,
      date: base?.date ?? '', game: gameNumber, teamNames: {0: nameOn(2), 1: nameOn(3)},
      series: {
        id: series.id, teams: [...series.teams], bestOf: series.bestOf, sourceUrl: event.url,
        // Earlier games missing from the archive still count toward the score.
        ...games.length < finished ? {recordedResult: {wins: [...series.wins], games: finished + 1, missing: []}} : {},
      },
      sourceUrl: event.url,
    } as OfficialMatch['event'],
  };

  const scoreboard = {
    winner: current.winner,
    players: players.map((player, slot) => ({
      accountId: accountId(player.steamId) ?? 0, slot, team: slotTeam(player), name: player.name,
      hero: heroOf(player)?.name ?? `Hero ${player.hero}`, heroId: player.hero, image: heroOf(player)?.image ?? '', mvp: false,
      netWorth: player.souls, kills: player.kills, deaths: player.deaths, assists: player.assists,
      damage: player.damage, objectiveDamage: player.objective, healing: player.healing, items: heldItems(player),
    })),
  };

  return <>
    <Dialog label="Live series" title="Series overview" className="series-dialog" onClose={onClose}>
      <SeriesOverview matches={[...games, current]} live={{id: liveId, clock, ended, watchUrl: entry.watchUrl, waiting: feed?.message
        || `Waiting for the game's match ID from the stream. This checks every ${pollSeconds} seconds and fills in on its own.`}} onOpenGame={match => {
        if (match.id === liveId) return setScoreboardOpen(true);
        const found = games.find(entry => entry.id === match.id);
        if (found?.detailUrl) setOpenGame({kind: 'official', url: found.detailUrl, event: found.event});
      }}/>
    </Dialog>
    {openGame && <SavedMatchDialog match={openGame} layered onClose={() => setOpenGame(null)}/>}
    {scoreboardOpen && <Dialog label="Live match details" className="match-detail-dialog" layered onClose={() => setScoreboardOpen(false)}
      title={<>{current.event.name} · {current.event.region} {current.event.stage} · Game {gameNumber}{' '}
        {ended ? <span className="event-status">Final</span> : <span className="upcoming-live">Live</span>}</>}>
      <div className="match-overview">
        {players.length ? <RankedMatchStats scoreboard={scoreboard} teamNames={[nameOn(2), nameOn(3)]} itemsLabel="Items"/>
          : <p className="load-state" role="status">{feed?.message
            || `Waiting for the game's match ID from the stream. This checks every ${pollSeconds} seconds.`}</p>}
        <div className="overview-footer">
          <span>{test ? `Simulated game, made-up stats at ${previewSpeed}× speed` : game ? `#${game.matchId}` : 'Match ID not read yet'} · {clock} · {ended
            ? winner ? `${nameOn(winner)} victory` : 'Final' : `Live, updates every ${refreshSeconds} seconds`}</span>
          <div className="match-source-links">
            <a href={entry.watchUrl} target="_blank" rel="noreferrer">Watch on YouTube <ExternalLink size={13}/></a>
          </div>
        </div>
      </div>
    </Dialog>}
  </>;
}
