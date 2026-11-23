import events from './data/events.json';
import archiveBuilds from './data/archive-builds.json';
import ranked from './data/ranked.json';
import type {RankedMatch, RankedSnapshot} from './ranked';
import {getTopObjectiveDamage} from './deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor} from './match-leaders.mjs';

type ArchivedGame = typeof events[number];
type ArchivedBuild = {healing: number | null; items: RankedMatch['build']['items']};
const builds: Record<string, Record<number, ArchivedBuild | undefined> | undefined> = archiveBuilds;
const snapshot = ranked as RankedSnapshot;
const patches = new Map(snapshot.patches.map(patch => [patch.id, patch.name]));

type HistorySummary = {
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
export type ProHistoryMatch = HistorySummary & {
  kind: 'pro';
  matchId: string;
  event: ArchivedGame['event'];
  detailUrl: string;
  slot: number;
  mvp?: boolean;
  team: string;
  opponent: string;
  build?: ArchivedBuild;
};
export type HistoryMatch = ProHistoryMatch | (HistorySummary & {kind: 'ranked'; match: RankedMatch; patch?: string});
export type PlayerHistory = {id: number; name: string; matches: HistoryMatch[]};

const histories = new Map<number, PlayerHistory>();
for (const {id, name} of snapshot.roster) {
  histories.set(id, {id, name, matches: []});
}

for (const match of snapshot.matches) {
  histories.get(match.accountId)?.matches.push({
    kind: 'ranked', id: `ranked-${match.id}`, playedAt: match.playedAt, hero: match.hero, won: match.won,
    kda: match.kda, netWorth: match.netWorth, heroDamage: match.heroDamage, duration: match.build.duration,
    objectiveDamage: match.objectiveDamage ?? null,
    topObjectiveDamage: match.topObjectiveDamage ?? null,
    leadingStats: match.leadingStats,
    match, patch: patches.get(match.patch),
  });
}

for (const game of events) {
  const topObjectiveDamage = getTopObjectiveDamage(game.players.map(player => player.objectiveDamage));
  const leaders = getMatchStatLeaders(game.players);
  for (const player of game.players) {
    const profile = histories.get(player.accountId) ?? {id: player.accountId, name: player.name, matches: []};
    profile.matches.push({
      kind: 'pro', id: `pro-${game.id}-${player.slot}`, matchId: game.id, event: game.event, detailUrl: game.detailUrl,
      playedAt: new Date(game.startTime * 1000).toISOString(),
      hero: {id: player.heroId, name: player.hero, image: player.image},
      won: game.winner === null ? null : game.winner === player.team,
      kda: [player.kills, player.deaths, player.assists], netWorth: player.netWorth, heroDamage: player.damage,
      objectiveDamage: player.objectiveDamage, topObjectiveDamage, leadingStats: leadingStatsFor(player, leaders),
      duration: game.duration, slot: player.slot, mvp: player.mvp,
      build: builds[game.id]?.[player.slot],
      team: game.event.teamNames[player.team === 0 ? '0' : '1'],
      opponent: game.event.teamNames[player.team === 0 ? '1' : '0'],
    });
    histories.set(player.accountId, profile);
  }
}

export function getPlayerHistory(id: string) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return;
  const player = histories.get(Number(id));
  if (player?.matches.length) {
    return {...player, matches: [...player.matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt))};
  }
}

export function listPlayerHistories() {
  return [...histories.values()].filter(player => player.matches.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({id, name, matches}) => ({
      id, name, ranked: matches.filter(match => match.kind === 'ranked').length,
      pro: matches.filter(match => match.kind === 'pro').length,
    }));
}
