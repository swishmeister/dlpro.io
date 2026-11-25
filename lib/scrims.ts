import archived from './data/events.json';
import snapshot from './data/scrims.json';
import brackets from './data/official-brackets.json';
import officialSeries from './data/team-official-series.json';
import {reconcileScrims} from './competitive-classification.mjs';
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
const matches: ScrimMatch[] = (scrims as SavedScrimMatch[]).map(match => ({
  ...match,
  regions: [...new Set(match.sides.flatMap(side => {
    const region = side.name ? teamRegion(side.name) : undefined;
    return region ? [region] : [];
  }))].sort(),
}));
export const scrimSnapshot = {teams: snapshot.teams, matches};
