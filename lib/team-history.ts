import {scrimSnapshot as scrims} from './scrims';
import {official, type OfficialMatch} from './pro-archive';
import type {ScrimMatch} from './scrims';
import {nightShiftStandings} from './night-shift-standings';
import {getScrimStandings} from './scrim-standings';
import {teamRegion} from './team-region';
import {teamBrand, teamDirectory, teamSlug} from './team-brand';
import {currentRoster} from './team-rosters';
import {rosterNationality, type PlayerNationality} from './player-nationality';
import {teamTrophies, type Trophy} from './trophies';

type OfficialEvent = {name: string; date: string; tier?: string; series: {id: string; matches: OfficialMatch[]}[]};
type TeamRank = {region: string; place: number | null; rating: number};

export type TeamHistory = {
  name: string;
  roster: {name: string; accountId?: number; nationality?: PlayerNationality}[];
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

/** Every team with a page (/teams/[slug]), for the site search. */
export const listTeams = () => [...teamNames].map(([slug, name]) => ({slug, name}));

function rankFor(standings: typeof nightShiftStandings | ReturnType<typeof getScrimStandings>, slug: string) {
  for (const standing of standings) {
    const {region, teams} = standing;
    const index = teams.findIndex(team => teamSlug(team.name) === slug);
    if (index !== -1) return {region, place: index + 1, rating: teams[index].rating};
    if ('provisional' in standing) {
      const team = standing.provisional.find(team => teamSlug(team.name) === slug);
      if (team) return {region, place: null, rating: team.rating};
    }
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
    const group = groups.get(key) ?? {name, date, tier: event.tier, series: []};
    const id = `${event.region}:${event.series?.id ?? game.id}`;
    const series = group.series.find(series => series.id === id);
    if (series) series.matches.push(game);
    else group.series.push({id, matches: [game]});
    groups.set(key, group);
  }

  return {
    name,
    roster: currentRoster(name).map(player => ({...player, nationality: rosterNationality(slug, player)})),
    rosterSource: brand?.rosterSource,
    region: teamRegion(name),
    proRank: rankFor(nightShiftStandings, slug),
    scrimRank: rankFor(getScrimStandings(), slug),
    trophies: teamTrophies(slug),
    scrims: scrims.matches.filter(game => game.sides.some(side => side.name && teamSlug(side.name) === slug)),
    official: [...groups.values()],
  };
}
