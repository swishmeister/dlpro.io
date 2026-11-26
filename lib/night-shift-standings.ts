import champions from './data/night-shift-champions.json';
import brackets from './data/official-brackets.json';
import {official} from './pro-archive';
import {currentTeamName} from './team-brand';
import {teamRegion} from './team-region';
import {tournamentMetadata} from './tournament-tiers';
import {rateNightShift} from './team-elo.mjs';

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
const ratedBrackets = brackets.map(bracket => ({...bracket, ...tournamentMetadata(bracket.sourceUrl)}));

export function getOfficialStandingsAt(now: number) {
  return rateNightShift(officialGames, champions, currentTeamName, {brackets: ratedBrackets, teamRegion, now});
}

const tournament = getOfficialStandingsAt(Infinity);

export const nightShiftStandings = tournament.standings;
export const nightShiftTitles = tournament.titles;
export type NightShiftStanding = typeof nightShiftStandings[number];
