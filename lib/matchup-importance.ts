import {nightShiftStandings} from './night-shift-standings';
import {teamSlug} from './team-brand';

/* Current regional rank of every team in the Night Shift standings, keyed by team slug. */
const ranks = new Map<string, number>();
for (const {teams} of nightShiftStandings) {
  teams.forEach((team, index) => ranks.set(teamSlug(team.name), index + 1));
}

export function teamRank(name: string): number | undefined {
  return ranks.get(teamSlug(name));
}

/* How much a matchup should stand out, from 0 (ordinary) to 1 (#1 vs #2), based on both teams'
   current ranks: the closer both are to the top, the higher. A matchup with an unranked team
   scores 0. Rank sums: 1+2 → 1, 1+3 → .875, 2+3 → .75, 3+4 → .5, 5+6 and lower → 0. */
export function matchupImportance(teams: string[]): number {
  const [a, b] = teams.map(teamRank);
  if (!a || !b) return 0;
  return Math.max(0, Math.min(1, 1 - (a + b - 3) / 8));
}
