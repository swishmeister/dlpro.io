import type {CSSProperties} from 'react';
import {CalendarDays, ChevronRight, Clock, ExternalLink} from 'lucide-react';
import {matchupImportance, teamRank} from '@/lib/matchup-importance';
import {TeamLogo, TeamName} from './TeamIdentity';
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
};
export type MatchSummary = {
  id: string;
  duration: number;
  winner: number | null;
  players: SeriesPlayer[];
  event: {
    name: string;
    tier?: string;
    region: string;
    stage: string;
    game?: number;
    teamNames?: Record<number, string>;
    series?: {id: string; teams: string[]; bestOf: number; sourceUrl: string; recordedResult?: {wins: number[]; games: number}};
    liquipedia?: {revision: number; patch?: string; vod?: string};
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
  const missingGames = Math.max(0, (series?.recordedResult?.games ?? 0) - games.length);
  const wins = missingGames && series?.recordedResult ? series.recordedResult.wins : teams.map((name, index) =>
    games.filter(game => game.winner === teamIndex(game, name, index)).length
  );
  const heading = `${teams[0]} vs ${teams[1]} · ${region} ${stage}`;
  return {games, teams, wins, heading, region, stage, series, missingGames};
}

const eventDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric',
});

export function EventHeading({name, date, nightShift, tier}: {name: string; date: string; nightShift: boolean; tier?: string}) {
  return <div className="event-heading event-brand-heading">
    {nightShift && <img src="/branding/night-shift-na.webp" alt=""/>}
    <div>
      <div className="event-date"><CalendarDays size={16}/><time dateTime={date}>{eventDate.format(new Date(`${date}T12:00:00Z`))}</time></div>
      <div className="event-heading-title"><h2>{name}</h2><EventTierBadge tier={tier}/></div>
    </div>
  </div>;
}

export default function SeriesCard({matches, onOpen, showEvent = false, ranked = false}: {
  matches: MatchSummary[];
  onOpen: () => void;
  showEvent?: boolean;
  /* Highlight the matchup by the teams' current ranks (pro matches page). */
  ranked?: boolean;
}) {
  const {games, teams, wins, heading, region, stage, series, missingGames} = getSeriesDetails(matches);
  const gameCount = missingGames
    ? `${games.length} of ${games.length + missingGames} games archived`
    : `${games.length} ${games.length === 1 ? 'game' : 'games'}`;
  const importance = ranked ? matchupImportance(teams) : 0;
  const ranks = ranked ? teams.map(teamRank) : [];

  return <article className="series-card" aria-label={heading}
    data-importance={importance >= .85 ? 'headline' : importance > 0 ? 'ranked' : undefined}
    style={importance > 0 ? {'--importance': importance.toFixed(3)} as CSSProperties : undefined}>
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
          <span key={name} className={`series-team series-team-${index}`}>
            <strong><TeamName name={name} logo/></strong>
            {importance > 0 && ranks[index] && <small className="series-rank" title={`Ranked #${ranks[index]} in ${region}`}>#{ranks[index]}</small>}
          </span>
        )}
        <span className="series-score">
          <strong className={wins[0] > wins[1] ? 'score-winner' : ''}>{wins[0]}</strong>
          <span>–</span>
          <strong className={wins[1] > wins[0] ? 'score-winner' : ''}>{wins[1]}</strong>
        </span>
      </span>
  </article>;
}

const soulsFormat = new Intl.NumberFormat('en-US');
export const draftHeroCatalog: Record<number, {name: string; image: string}> = draftHeroes;
const patrons: Record<PatronSide, string> = {amber: 'Hidden King', sapphire: 'Archmother'};

function finalSouls(players: SeriesPlayer[]) {
  if (!players.length) return null;
  let total = 0;
  for (const {netWorth} of players) {
    if (typeof netWorth !== 'number' || !Number.isFinite(netWorth)) return null;
    total += netWorth;
  }
  return total;
}

export function SeriesGames({matches, onOpenGame}: {
  matches: MatchSummary[];
  onOpenGame: (match: MatchSummary) => void;
}) {
  const {games, teams, series} = getSeriesDetails(matches);
  return <section className="series-games" aria-labelledby="series-games-title">
    <div className="series-games-heading">
      <div>
        <h3 id="series-games-title">Games</h3>
        <p className="muted">Final team souls (net worth)</p>
      </div>
      {series && <a href={series.sourceUrl} target="_blank" rel="noreferrer">
        {series.sourceUrl.includes('liquipedia.net/') ? 'Liquipedia bracket' : 'Event bracket'} <ExternalLink size={13}/>
      </a>}
    </div>
    <div className="series-game-list">
      {games.map(game => {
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
        const [first, second] = lineups;
        const winner = lineups.find(team => team.won)?.name;
        const high = Math.max(first.souls ?? 0, second.souls ?? 0);
        const low = Math.min(first.souls ?? 0, second.souls ?? 0);
        const lead = low > 0 && high > low ? `+${((high - low) / low * 100).toFixed(1)}%` : null;
        const summary = lineups.map(team => `${team.name}${team.souls === null ? ', souls unavailable' : ` ${soulsFormat.format(team.souls)} souls`}`).join(', ');
        const duration = `${Math.floor(game.duration / 60)}:${String(game.duration % 60).padStart(2, '0')}`;
        return <button
          key={game.id}
          className="series-game-row"
          aria-label={`Game ${game.event.game ?? 1}, ${summary}, ${winner ? winner + ' wins' : 'no winner'}, ${duration}`}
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
          <span className="game-card-header">
            <strong>Game {game.event.game ?? 1}</strong>
            <span className="game-duration"><Clock size={14} aria-hidden="true"/>{duration}</span>
            <ChevronRight className="game-chevron" size={16} aria-hidden="true"/>
          </span>
          <span className="game-opponents">
            {lineups.map(team => <span className="game-lineup" data-won={team.won} key={team.name}>
              <span className="game-team">
                <TeamLogo team={team.name}/>
                <span>
                  <strong>{team.name}</strong>
                  <span className={`game-patron ${team.side}`}>{patrons[team.side]}</span>
                </span>
                {team.won && <small className="game-win">Won</small>}
              </span>
              <span className="game-souls">
                <strong>{team.souls === null ? '—' : soulsFormat.format(team.souls)} <span>souls</span></strong>
                {lead && team.souls === high && <small title="Soul lead relative to the other team’s total">{lead}</small>}
              </span>
              <span className="game-heroes" role="group" aria-label={`${team.name} heroes played`}>
                {team.players.map((player, i) => <span key={player.slot ?? i} title={player.hero}>
                  {player.image ? <img src={player.image} alt={player.hero}/> : <span aria-label={player.hero}>{player.hero.slice(0, 2)}</span>}
                </span>)}
              </span>
              <span className="game-bans">
                <span>Bans</span>
                {team.bans === undefined || team.bans === null ? <span>Unavailable</span> :
                 team.bans.length === 0 ? <span>None</span> :
                 team.bans.map((id, index) => {
                   const hero = draftHeroCatalog[id];
                   const phase = team.firstRoundBans?.includes(id) ? 'First-round ban' : 'Ban';
                   return <span className="game-ban-hero" key={`${id}-${index}`} title={`${hero?.name ?? `Hero ${id}`} · ${phase}`}>
                     {hero?.image ? <img src={hero.image} alt={hero.name}/> : String(id)}
                   </span>;
                 })}
              </span>
            </span>)}
          </span>
        </button>;
      })}
    </div>
  </section>;
}
