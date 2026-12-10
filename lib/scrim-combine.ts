import type {ScrimPatch, ScrimRatingContext, ScrimStanding} from './scrim-standings';
import {rateScrimPatch} from './team-elo.mjs';

/* Scrim standings over any mix of patches, worked out in the browser: the scrims of every chosen patch are
   replayed, in order, from the official ratings at the start of the earliest one, as a single patch's standings
   are on the server. Kept free of data imports; the server sends the per-patch baselines and team names. */
export function combinedScrimStandings(patches: ScrimPatch[], context: ScrimRatingContext): ScrimStanding[] {
  if (patches.length === 1) return patches[0].standings;
  if (!patches.length) return [];
  const earliest = patches.reduce((first, patch) => patch.start < first.start ? patch : first);
  const matches = patches.flatMap(patch => patch.matches);
  const canonical = (name: string) => context.teams[name]?.name ?? name;
  const tracked = new Set(context.tracked);
  return earliest.baseline.map(({region, teams}) => {
    const regional = matches.filter(match => match.sides.every(side => side.name && context.teams[side.name]?.region === region));
    const board = rateScrimPatch(regional, teams, context.now, canonical);
    return {region, rated: board.rated, teams: board.teams.filter(team => tracked.has(team.name) || team.wins + team.losses > 0)};
  });
}
