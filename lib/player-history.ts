import {rankedBuilds, rankedSnapshot, withBuild, type RankedSummaryMatch} from './ranked-snapshot';
import {currentPlayerTeam} from './team-rosters';
import {teamRegion} from './team-region';
import {primaryAccount, primaryPlayerName} from './player-accounts';
import {playerNationality, type PlayerNationality} from './player-nationality';
import {playerTrophies, type Trophy} from './trophies';
import {playerRank, type PlayerRank} from './player-rank';
import type {RankedMatch} from './ranked';
import {competitiveHistory, withCompetitiveBuilds, type CompetitiveHistoryMatch, type HistorySummary} from './competitive-history';

const snapshot = rankedSnapshot;
const patches = new Map(snapshot.patches.map(patch => [patch.id, patch.name]));
/* Published patches, oldest first; a match belongs to the latest patch published before it. */
const patchTimeline = snapshot.patches.filter(patch => patch.id !== 'unknown').sort((a, b) => a.id.localeCompare(b.id));
function patchAt(playedAt: string) {
  let found: string | undefined;
  for (const patch of patchTimeline) if (patch.id <= playedAt) found = patch.id;
  return found;
}
function matchPatches(matches: HistoryMatch[]) {
  const matchPatch: Record<string, string> = {};
  // The current patch is always offered, as the patch filter's default.
  const current = patchTimeline.at(-1)?.id;
  const used = new Set<string>(current ? [current] : []);
  for (const match of matches) {
    const id = patchAt(match.playedAt);
    if (!id) continue;
    matchPatch[match.id] = id;
    used.add(id);
  }
  const list = [...used].sort((a, b) => b.localeCompare(a)).map(id => ({id, name: patches.get(id) ?? id}));
  return {patches: list, matchPatch};
}
export type HistoryMatch = CompetitiveHistoryMatch | (HistorySummary & {kind: 'ranked'; match: RankedMatch; patch?: string});
type History = {id: number; name: string; matches: HistoryMatch[]};
export type PlayerHistory = History & {team: string | null; region?: string; nationality?: PlayerNationality; trophies: Trophy[]; rank?: PlayerRank;
  /* Patches this player has matches on, newest first, and the patch id of each match. */
  patches: {id: string; name: string}[]; matchPatch: Record<string, string>;
};

/* Ranked matches are kept without builds until a profile is rendered (see lib/ranked-snapshot.ts). */
type StoredMatch = CompetitiveHistoryMatch | (Omit<Extract<HistoryMatch, {kind: 'ranked'}>, 'match'> & {match: RankedSummaryMatch});
const histories = new Map<number, Omit<History, 'matches'> & {matches: StoredMatch[]}>();
for (const {id, name} of snapshot.roster) {
  const account = primaryAccount(id);
  if (!histories.has(account)) histories.set(account, {id: account, name: primaryPlayerName(id, name), matches: []});
}

for (const match of snapshot.matches) {
  histories.get(primaryAccount(match.accountId))?.matches.push({
    kind: 'ranked', id: `ranked-${match.id}`, playedAt: match.playedAt, hero: match.hero, won: match.won,
    kda: match.kda, netWorth: match.netWorth, heroDamage: match.heroDamage, duration: match.build.duration,
    objectiveDamage: match.objectiveDamage ?? null,
    topObjectiveDamage: match.topObjectiveDamage ?? null,
    leadingStats: match.leadingStats,
    match, patch: patches.get(match.patch),
  });
}

for (const match of competitiveHistory) {
  const account = primaryAccount(match.accountId);
  const profile = histories.get(account) ?? {id: account, name: primaryPlayerName(match.accountId, match.player), matches: []};
  profile.matches.push(match);
  histories.set(profile.id, profile);
}

function storedHistory(id: string) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return;
  const player = histories.get(primaryAccount(Number(id)));
  return player?.matches.length ? player : undefined;
}

/** A profile's display name, without loading its matches' builds. */
export function getPlayerName(id: string) {
  return storedHistory(id)?.name;
}

export async function getPlayerHistory(id: string): Promise<PlayerHistory | undefined> {
  const player = storedHistory(id);
  if (player) {
    const team = currentPlayerTeam(player.id);
    // Only this profile's builds are loaded: one module per account it has ranked matches on.
    const accounts = new Set(player.matches.flatMap(match => match.kind === 'ranked' ? [match.match.accountId] : []));
    const builds = Object.assign({}, ...await Promise.all([...accounts].map(rankedBuilds)));
    // Its pro and scrim builds likewise: one static file per account (lib/competitive-static.mjs).
    const competitive = await withCompetitiveBuilds(player.matches.filter((match): match is CompetitiveHistoryMatch => match.kind !== 'ranked'));
    const matches = [...competitive, ...player.matches.flatMap((match): HistoryMatch[] => {
      if (match.kind !== 'ranked') return [];
      const full = withBuild(match.match, builds);
      return full ? [{...match, match: full}] : [];
    })].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
    const playedRegion = matches.flatMap(match => {
      if (match.kind === 'ranked') return [];
      const region = teamRegion(match.team) ?? match.event.region;
      return region === 'NA' || region === 'EU' || region === 'SA' ? [region] : [];
    })[0];
    return {
      ...player,
      team,
      region: (team ? teamRegion(team) : undefined) ?? playedRegion,
      nationality: playerNationality(player.id),
      trophies: playerTrophies(player.id),
      rank: playerRank(player.id),
      matches,
      ...matchPatches(matches),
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
