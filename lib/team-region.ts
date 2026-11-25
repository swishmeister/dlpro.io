import events from './data/events.json';
import {currentTeamName, teamBrand} from './team-brand';

const regionsByTeam = new Map(events.filter(game => game.event.edition).sort((a, b) => a.startTime - b.startTime)
  .flatMap(game => game.event.teams.map(name => [currentTeamName(name), game.event.region] as const)));

export function teamRegion(name: string) {
  return teamBrand(name)?.region ?? regionsByTeam.get(currentTeamName(name));
}
