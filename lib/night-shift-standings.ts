import champions from './data/night-shift-champions.json';
import brackets from './data/official-brackets.json';
import {official} from './pro-archive';
import {scrimSnapshot as scrims} from './scrims';
import {currentTeamName} from './team-brand';
import {teamRegion} from './team-region';
import {tournamentMetadata} from './tournament-tiers';
import {rateNightShift, rateScrimForm} from './team-elo.mjs';

const officialGames = official.flatMap(({event, winner, ...match}) => {
  if (winner !== 0 && winner !== 1) return [];
  const winnerName = event.teamNames[winner];
  const teams = event.series?.teams ?? Object.values(event.teamNames);
  if (!winnerName || teams.length !== 2) return [];
  const edition = /^Night Shift #(\d+)$/.exec(event.name)?.[1];
  const sourceUrl = event.series?.sourceUrl ?? '';
  return [{
    ...match, winner,
    event: {...event, edition: edition ? Number(edition) : undefined, teams, winnerName,
      sourceUrl, ...tournamentMetadata(sourceUrl)},
  }];
});
// Only recorded results feed the tournament snapshot. Keep it consistent
// across worker startup and browser hydration.
const tournament = rateNightShift(officialGames, champions, currentTeamName, {
  brackets: brackets.map(bracket => ({...bracket, ...tournamentMetadata(bracket.sourceUrl)})), teamRegion,
});

export const nightShiftStandings = tournament.standings;
export const nightShiftTitles = tournament.titles;
export type NightShiftStanding = typeof nightShiftStandings[number];

export function getScrimStandings(now = Date.now() / 1000) {
  return nightShiftStandings.map(({region}) => ({
    region,
    ...rateScrimForm(scrims.matches.filter(match =>
      match.sides.every(side => side.name && teamRegion(side.name) === region)
    ), tournament.changes, now, currentTeamName),
  }));
}

export type ScrimStanding = ReturnType<typeof getScrimStandings>[number];
