import ranked from './data/ranked.json';
import {currentPlayerTeam} from './team-rosters';
import {playerTrophies, type Trophy} from './trophies';
import type {RankedMatch, RankedSnapshot} from './ranked';
import {competitiveHistory, type CompetitiveHistoryMatch, type HistorySummary} from './competitive-history';

const snapshot = ranked as RankedSnapshot;
const patches = new Map(snapshot.patches.map(patch => [patch.id, patch.name]));
export type HistoryMatch = CompetitiveHistoryMatch | (HistorySummary & {kind: 'ranked'; match: RankedMatch; patch?: string});
type History = {id: number; name: string; matches: HistoryMatch[]};
export type PlayerHistory = History & {team: string | null; trophies: Trophy[]};

const histories = new Map<number, History>();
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

for (const match of competitiveHistory) {
  const profile = histories.get(match.accountId) ?? {id: match.accountId, name: match.player, matches: []};
  profile.matches.push(match);
  histories.set(profile.id, profile);
}

export function getPlayerHistory(id: string): PlayerHistory | undefined {
  if (!/^[1-9]\d{0,9}$/.test(id)) return;
  const player = histories.get(Number(id));
  if (player?.matches.length) {
    return {
      ...player,
      team: currentPlayerTeam(player.id),
      trophies: playerTrophies(player.id),
      matches: [...player.matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt)),
    };
  }
}

export function listPlayerHistories() {
  return [...histories.values()].filter(player => player.matches.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({id, name, matches}) => ({
      id, name, ranked: matches.filter(match => match.kind === 'ranked').length,
      pro: matches.filter(match => match.kind !== 'ranked').length,
    }));
}
