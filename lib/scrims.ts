import archived from './data/events.json';
import snapshot from './data/scrims.json';
import brackets from './data/official-brackets.json';
import officialSeries from './data/team-official-series.json';
import {reconcileScrims} from './competitive-classification.mjs';
import {teamBrand} from './team-brand';
import {teamRegion} from './team-region';
import type {RankedHero} from './ranked';

export type ScrimTeam = {
  name: string;
  players: {accountId: number; name: string}[];
};

export type ScrimSide = {
  name: string | null;
  registeredPlayers: number;
  heroes: RankedHero[];
};

type SavedScrimMatch = {
  id: string;
  startTime: number;
  duration: number;
  winner: number;
  sides: ScrimSide[];
};
export type ScrimMatch = SavedScrimMatch & {regions: string[]};

const officialIds = [...archived.map(game => game.id), ...officialSeries.flatMap(series => series.matches)];
const {scrims} = reconcileScrims(snapshot.matches, brackets, officialIds);
/** A scrim's regions: its teams' regions. When only one team is in the team library (team-directory.json), the
    scrim takes that team's region, whatever the other team's Night Shift history says. */
function scrimRegions(sides: ScrimSide[]) {
  const listed = sides.flatMap(side => side.name && teamBrand(side.name)?.region ? [teamBrand(side.name)!.region] : []);
  if (listed.length === 1) return listed;
  return [...new Set(sides.flatMap(side => {
    const region = side.name ? teamRegion(side.name) : undefined;
    return region ? [region] : [];
  }))].sort();
}
const matches: ScrimMatch[] = (scrims as SavedScrimMatch[]).map(match => ({...match, regions: scrimRegions(match.sides)}));
export const scrimSnapshot = {teams: snapshot.teams, matches};
