import {CalendarDays, ChevronRight} from 'lucide-react';
import {TeamName} from './TeamIdentity';
import {EventTierBadge} from './ArchiveBadges';
export {TeamLogo} from './TeamIdentity';
import draftHeroes from '@/lib/data/draft-heroes.json';

type PatronSide = 'amber' | 'sapphire';
export type DraftTeam = {
  name: string;
  side?: PatronSide;
  picks: number[] | null;
  bans: number[] | null;
  firstRoundBans?: number[];
};
export type SeriesPlayer = {
  accountId?: number | null;
  slot?: number;
  team: number;
  name: string;
  hero: string;
  heroId?: number;
  image?: string;
  kills: number | null;
  deaths?: number | null;
  assists?: number | null;
  damage?: number | null;
  netWorth?: number | null;
  objectiveDamage?: number | null;
  healing?: number | null;
  mvp?: boolean;
};
export type MissingGameReason = 'advantage' | 'no-id' | 'unavailable' | 'rejected';
/** A game the bracket records but the archive has no replay for: winner is an index into series.teams. */
export type MissingGame = {game: number; winner: number; reason: MissingGameReason};
export const missingGameText: Record<MissingGameReason, string> = {
  advantage: 'Awarded by bracket advantage. No game was played.',
  'no-id': 'Liquipedia lists no match ID for this game, and its lobby hasn’t turned up in the Deadlock API.',
  unavailable: 'Liquipedia lists a match ID, but the Deadlock API has no replay for it.',
  rejected: 'The match ID on Liquipedia points to a different game, so it isn’t shown.',
};
export type DraftDiscrepancy = 'draft' | 'sides' | 'length';

export type MatchSummary = {
  id: string;
  duration: number;
  /** The game's saved detail file (players with their purchases); missing for imported matches. */
  detailUrl?: string | null;
  winner: number | null;
  players: SeriesPlayer[];
  event: {
    name: string;
    tier?: string;
    region: string;
    stage: string;
    game?: number;
    teamNames?: Record<number, string>;
    series?: {id: string; teams: string[]; bestOf: number; sourceUrl: string; recordedResult?: {wins: number[]; games: number; missing?: MissingGame[]}};
    liquipedia?: {revision: number; patch?: string; vod?: string; discrepancies?: string[]};
    draft?: {teams: DraftTeam[]};
  };
};

export function teamIndex(match: MatchSummary, name: string, fallback: number) {
  if (match.event.teamNames?.[0] === name) return 0;
  if (match.event.teamNames?.[1] === name) return 1;
  return fallback;
}

export function getSeriesDetails(matches: MatchSummary[]) {
  const games = [...matches].sort((a, b) => (a.event.game ?? 1) - (b.event.game ?? 1));
  const first = games[0];
  const {region, stage, series, teamNames} = first.event;
  const teams = series?.teams ?? [teamNames?.[0] ?? 'The Amber Hand', teamNames?.[1] ?? 'The Sapphire Flame'];
  const recorded = series?.recordedResult;
  const played = new Set(games.map(game => game.event.game ?? 1));
  const missing = (recorded?.missing ?? []).filter(game => !played.has(game.game) && teams[game.winner]);
  const unrecorded = Math.max(0, (recorded?.games ?? 0) - games.length);
  const advantages = missing.filter(game => game.reason === 'advantage').length;
  // Games that were played but have no replay here; an advantage game was never played.
  const missingGames = Math.max(0, unrecorded - advantages);
  const wins = unrecorded && recorded ? recorded.wins : teams.map((name, index) =>
    games.filter(game => game.winner === teamIndex(game, name, index)).length
  );
  const heading = `${teams[0]} vs ${teams[1]} · ${region} ${stage}`;
  return {games, teams, wins, heading, region, stage, series, missingGames, missing, advantages};
}

export function gameCountLabel(archived: number, missingGames: number, advantages: number) {
  const count = missingGames
    ? `${archived} of ${archived + missingGames} games archived`
    : `${archived} ${archived === 1 ? 'game' : 'games'}`;
  return advantages ? `${count} · ${advantages}-game advantage` : count;
}

const eventDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
});

/* An event's heading in the archive. With links, it opens the event's page (bracket and results); a day
   holding two editions (Night Shift NA and EU) gets one link per region. */
export function EventHeading({name, date, nightShift, tier, links = []}: {
  name: string; date: string; nightShift: boolean; tier?: string; links?: {href: string; region?: string}[];
}) {
  return <div className="event-heading event-brand-heading">
    {nightShift && <img src="/branding/night-shift-na.webp" alt=""/>}
    <div>
      <div className="event-date"><CalendarDays size={16}/><time dateTime={date}>{eventDate.format(new Date(`${date}T12:00:00Z`))}</time></div>
      <div className="event-heading-title">
        <h2>{links.length === 1 ? <a className="event-heading-link" href={links[0].href} target="_self">{name}</a> : name}</h2>
        <EventTierBadge tier={tier}/>
        {links.map(link => <a key={link.href} className="event-page-link" href={link.href} target="_self">
          {links.length > 1 && link.region ? `${link.region} bracket` : 'Bracket & results'}<ChevronRight size={14} aria-hidden="true"/>
        </a>)}
      </div>
    </div>
  </div>;
}

/* Win and loss styling: the winner's score is green and the loser's red, the losing team is dimmed, and an
   edge marks the result: on the winner's side of a neutral card, or for a team's own page (perspective) green
   for its wins and red for its losses. A tied series (a Bo2 split) stays neutral. */
export default function SeriesCard({matches, onOpen, showEvent = false, perspective}: {
  matches: MatchSummary[];
  onOpen: () => void;
  showEvent?: boolean;
  /** The team whose page the card is on. */
  perspective?: string;
}) {
  const {games, teams, wins, heading, region, stage, series, missingGames, advantages} = getSeriesDetails(matches);
  const gameCount = gameCountLabel(games.length, missingGames, advantages);
  const winner = wins[0] > wins[1] ? 0 : wins[1] > wins[0] ? 1 : null;
  const side = perspective === undefined ? -1 : teams.indexOf(perspective);
  const outcome = winner === null ? undefined : side >= 0 ? (side === winner ? 'win' : 'loss') : undefined;

  return <article className="series-card" aria-label={heading} data-winner={winner ?? undefined} data-outcome={outcome}>
    <button
      className="series-toggle match-row-open"
      aria-label={`${heading}, series score ${wins[0]} to ${wins[1]}, ${gameCount}`}
      aria-haspopup="dialog"
      onClick={onOpen}
    />
      <span className="series-meta">
        <b className={`region-tag ${region.toLowerCase()}`}>{region}</b>
        {showEvent && <><span className="series-event-name">{games[0].event.name}</span><EventTierBadge tier={games[0].event.tier}/></>}
        <span>{stage}</span>
        {series && <span className="series-format">Best of {series.bestOf}</span>}
        <span className="series-game-count">{gameCount}<ChevronRight size={17}/></span>
      </span>
      <span className="series-matchup">
        {teams.map((name, index) =>
          <span key={name} className={`series-team series-team-${index}`} data-result={winner === null ? undefined : winner === index ? 'won' : 'lost'}>
            <strong><TeamName name={name} logo/></strong>
          </span>
        )}
        <span className="series-score">
          <strong className={winner === 0 ? 'score-winner' : winner === 1 ? 'score-loser' : ''}>{wins[0]}</strong>
          <span>–</span>
          <strong className={winner === 1 ? 'score-winner' : winner === 0 ? 'score-loser' : ''}>{wins[1]}</strong>
        </span>
      </span>
  </article>;
}

export const draftHeroCatalog: Record<number, {name: string; image: string}> = draftHeroes;
export const patrons: Record<PatronSide, string> = {amber: 'Hidden King', sapphire: 'Archmother'};

export function finalSouls(players: SeriesPlayer[]) {
  if (!players.length) return null;
  let total = 0;
  for (const {netWorth} of players) {
    if (typeof netWorth !== 'number' || !Number.isFinite(netWorth)) return null;
    total += netWorth;
  }
  return total;
}
