import scrims from './data/scrims.json';
import {official, type OfficialMatch} from './pro-archive';
import type {ScrimMatch} from './scrims';
import {getScrimStandings, nightShiftStandings, teamRegion} from './night-shift-standings';
import {teamBrand, teamDirectory, teamSlug} from './team-brand';
import {currentRoster} from './team-rosters';
import {teamTrophies, type Trophy} from './trophies';

type OfficialEvent = {name: string; date: string; series: {id: string; matches: OfficialMatch[]}[]};
type TeamRank = {region: string; place: number; rating: number};

export type TeamHistory = {
  name: string;
  roster: {name: string; accountId?: number}[];
  rosterSource?: string;
  region?: string;
  proRank: TeamRank | null;
  scrimRank: TeamRank | null;
  trophies: Trophy[];
  scrims: ScrimMatch[];
  official: OfficialEvent[];
};

const teamNames = new Map([
  ...official.flatMap(game => game.event.series?.teams ?? Object.values(game.event.teamNames)),
  ...scrims.teams.map(team => team.name),
  ...teamDirectory.map(team => team.name),
].map(name => [teamSlug(name), teamBrand(name)?.name ?? name]));

function rankFor(standings: typeof nightShiftStandings | ReturnType<typeof getScrimStandings>, slug: string) {
  for (const {region, teams} of standings) {
    const index = teams.findIndex(team => teamSlug(team.name) === slug);
    if (index !== -1) return {region, place: index + 1, rating: teams[index].rating};
  }
  return null;
}

export function getTeamHistory(slug: string): TeamHistory | null {
  const name = teamNames.get(slug);
  if (!name) return null;
  const brand = teamBrand(name);
  const groups = new Map<string, OfficialEvent>();
  for (const game of official) {
    const {event} = game;
    const teams = event.series?.teams ?? Object.values(event.teamNames);
    if (!teams.some(team => teamSlug(team) === slug)) continue;

    const {name, date} = event;
    const key = `${date}:${name}`;
    const group = groups.get(key) ?? {name, date, series: []};
    const id = `${event.region}:${event.series?.id ?? game.id}`;
    const series = group.series.find(series => series.id === id);
    if (series) series.matches.push(game);
    else group.series.push({id, matches: [game]});
    groups.set(key, group);
  }

  return {
    name,
    roster: currentRoster(name),
    rosterSource: brand?.rosterSource,
    region: teamRegion(name),
    proRank: rankFor(nightShiftStandings, slug),
    scrimRank: rankFor(getScrimStandings(), slug),
    trophies: teamTrophies(slug),
    scrims: scrims.matches.filter(game => game.sides.some(side => side.name && teamSlug(side.name) === slug)),
    official: [...groups.values()],
  };
}
