import events from './data/events.json';
import champions from './data/night-shift-champions.json';
import scrims from './data/scrims.json';
import {teamBrand} from './team-brand';
import {rateNightShift, rateScrimForm} from './team-elo.mjs';

const canonicalName = (name: string) => teamBrand(name)?.name ?? name;
const tournament = rateNightShift(events, champions, canonicalName);

export const nightShiftStandings = tournament.standings;
export const nightShiftTitles = tournament.titles;
export type NightShiftStanding = typeof nightShiftStandings[number];

const regionsByTeam = new Map(events.filter(game => game.event.edition).sort((a, b) => a.startTime - b.startTime)
  .flatMap(game => game.event.teams.map(name => [canonicalName(name), game.event.region] as const)));

export function teamRegion(name: string) {
  return teamBrand(name)?.region ?? regionsByTeam.get(canonicalName(name));
}

export function getScrimStandings(now = Date.now() / 1000) {
  return nightShiftStandings.map(({region}) => ({
    region,
    ...rateScrimForm(scrims.matches.filter(match =>
      match.sides.every(side => side.name && teamRegion(side.name) === region)
    ), tournament.changes, now, canonicalName),
  }));
}

export type ScrimStanding = ReturnType<typeof getScrimStandings>[number];
