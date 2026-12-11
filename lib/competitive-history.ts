import {currentTeamName} from './team-brand';
import {primaryPlayerName} from './player-accounts';
import {scrimSnapshot} from './scrims';
import {official} from './pro-archive';
import events from './data/events.json';
// competitive-games.json without builds, written at build time; builds are static files (lib/competitive-static.mjs).
import savedGames from './data/competitive-server/games.json';
import {buildKey, competitiveStaticDir} from './competitive-static.mjs';
import {readStaticJson} from './static-assets';
import type {RankedMatch} from './ranked';
import {getTopObjectiveDamage} from './deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor} from './match-leaders.mjs';

/** A competitive player's final build. skills is their Tier 3 order, missing from builds saved before it was. */
type ArchivedBuild = {healing: number | null; items: RankedMatch['build']['items']; skills?: RankedMatch['build']['skills']};
type CompetitiveEvent = {
  name: string;
  stage: string;
  region?: string;
  game?: number;
  teamNames: Record<number, string>;
  /** The series the game belongs to (official games). */
  series?: {id: string; teams?: string[]};
};

export type HistorySummary = {
  id: string;
  playedAt: string;
  hero: RankedMatch['hero'];
  won: boolean | null;
  kda: RankedMatch['kda'];
  netWorth: number | null;
  heroDamage: number | null;
  objectiveDamage: number | null;
  topObjectiveDamage: number | null;
  leadingStats?: RankedMatch['leadingStats'];
  duration: number;
};

export type CompetitiveHistoryMatch = HistorySummary & {
  kind: 'pro' | 'scrim';
  eventTier?: string;
  matchId: string;
  /** The player's slot in the game; with matchId, the key their build is stored under. */
  slot: number;
  accountId: number;
  player: string;
  event: CompetitiveEvent;
  detailUrl: string;
  mvp?: boolean;
  team: string;
  opponent: string;
  /** Attached only where builds are shown (withCompetitiveBuilds). */
  build?: ArchivedBuild;
};

type CompetitiveGame = {
  id: string;
  startTime: number;
  duration: number;
  winner: number | null;
  event: CompetitiveEvent;
  detailUrl: string;
  players: {
    slot: number;
    team: number;
    accountId: number;
    name: string;
    heroId: number;
    hero: string;
    image: string;
    kills: number | null;
    deaths: number | null;
    assists: number | null;
    netWorth: number | null;
    damage: number | null;
    objectiveDamage: number | null;
    healing?: number | null;
    mvp?: boolean;
    build?: ArchivedBuild;
  }[];
};

const archivedIds = new Set(events.map(game => game.id));
const scrimsById = new Map(scrimSnapshot.matches.map(match => [match.id, match]));
const eventTiers = new Map(official.map(match => [match.id, match.event.tier]));
const extraGames: (CompetitiveGame & {kind: 'pro' | 'scrim'})[] = savedGames as (CompetitiveGame & {kind: 'pro' | 'scrim'})[];
const games: (CompetitiveGame & {kind: 'pro' | 'scrim'})[] = [
  ...events.map(game => ({...game, kind: 'pro' as const})),
  ...extraGames.filter(game => !archivedIds.has(game.id) && (game.kind === 'pro' || scrimsById.has(game.id))),
];

export const competitiveHistory: CompetitiveHistoryMatch[] = games.flatMap(game => {
  const topObjectiveDamage = getTopObjectiveDamage(game.players.map(player => player.objectiveDamage));
  const leaders = getMatchStatLeaders(game.players);
  return game.players.flatMap(player => {
    if (!Number.isSafeInteger(player.accountId) || player.accountId <= 0) return [];
    return [{
      kind: game.kind, id: `${game.kind}-${game.id}-${player.slot}`, matchId: game.id, slot: player.slot,
      eventTier: eventTiers.get(game.id),
      event: {...game.event, teamNames: Object.fromEntries(Object.entries(game.event.teamNames).map(([side, name]) => [side, currentTeamName(name)]))},
      detailUrl: game.detailUrl, accountId: player.accountId, player: primaryPlayerName(player.accountId, player.name),
      playedAt: new Date(game.startTime * 1000).toISOString(),
      hero: {id: player.heroId, name: player.hero, image: player.image},
      won: game.winner === null ? null : game.winner === player.team,
      kda: [player.kills, player.deaths, player.assists],
      netWorth: player.netWorth, heroDamage: player.damage, objectiveDamage: player.objectiveDamage,
      topObjectiveDamage, leadingStats: leadingStatsFor(player, leaders), duration: game.duration, mvp: player.mvp,
      team: currentTeamName(game.event.teamNames[player.team] ?? 'Opponents'),
      opponent: currentTeamName(game.event.teamNames[1 - player.team] ?? 'Opponents'),
    }];
  });
});

type Builds = Record<string, ArchivedBuild>;
const attach = (matches: CompetitiveHistoryMatch[], builds: Builds) =>
  matches.map(match => ({...match, build: builds[buildKey(match.matchId, match.slot)]}));

/** These matches with their builds, read from the static build files of the accounts that played them. */
export async function withCompetitiveBuilds(matches: CompetitiveHistoryMatch[]) {
  const accounts = [...new Set(matches.map(match => match.accountId))];
  const files = await Promise.all(accounts.map(id => readStaticJson<Builds>(`${competitiveStaticDir}/builds/account-${id}.json`)));
  return attach(matches, Object.assign({}, ...files));
}

/** A hero's competitive matches, newest first, with their builds (one static file for the hero). */
export async function getCompetitiveHeroMatches(heroId: number) {
  const matches = competitiveHistory.filter(match => match.hero.id === heroId)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  const builds = await readStaticJson<Builds>(`${competitiveStaticDir}/builds/hero-${heroId}.json`) ?? {};
  return attach(matches, builds);
}
