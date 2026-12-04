import {rankedSnapshot as ranked} from './ranked-snapshot';
import {getOfficialStandingsAt} from './night-shift-standings';
import {countRankedMatches} from './ranked';
import {scrimSnapshot as scrims, type ScrimMatch} from './scrims';
import {currentTeamName} from './team-brand';
import {rateScrimPatch} from './team-elo.mjs';
import {teamRegion} from './team-region';

const patches = ranked.patches.map(patch => ({...patch, start: Date.parse(patch.id) / 1000}))
  .filter(patch => Number.isFinite(patch.start))
  .sort((a, b) => b.start - a.start);
const unknown = {id: 'unknown', name: 'Patch unknown', start: -Infinity};
const trackedTeams = new Set(scrims.teams.map(team => currentTeamName(team.name)));

function scrimStandings(matches: ScrimMatch[], patchStart: number, now: number) {
  return getOfficialStandingsAt(patchStart).standings.map(({region, teams, provisional}) => {
    const regionalMatches = matches.filter(match =>
      match.sides.every(side => side.name && teamRegion(side.name) === region));
    const board = rateScrimPatch(regionalMatches, [...teams, ...provisional], now, currentTeamName);
    return {
      region,
      rated: board.rated,
      teams: board.teams.filter(team => trackedTeams.has(team.name) || team.wins + team.losses > 0),
    };
  });
}

export function getScrimStandings(now = Date.now() / 1000) {
  const latest = patches.find(patch => patch.start <= now) ?? unknown;
  return scrimStandings(scrims.matches.filter(match => match.startTime >= latest.start), latest.start, now);
}

export function getScrimPatchArchive(now = Date.now() / 1000) {
  const published = patches.filter(patch => patch.start <= now);
  const byPatch = new Map<string, ScrimMatch[]>();
  for (const match of scrims.matches) {
    if (match.startTime > now) continue;
    const patch = published.find(patch => patch.start <= match.startTime) ?? unknown;
    const matches = byPatch.get(patch.id) ?? [];
    matches.push(match);
    byPatch.set(patch.id, matches);
  }
  const archive = [...published, unknown].filter((patch, index) => index === 0 || byPatch.has(patch.id))
    .map(({id, name, start}) => {
      const matches = byPatch.get(id) ?? [];
      return {id, name, matches, standings: scrimStandings(matches, start, now)};
    });
  return {patches: archive, rankedMatchCount: countRankedMatches(ranked.matches, archive[0].id)};
}

export type ScrimStanding = ReturnType<typeof scrimStandings>[number];
export type ScrimPatch = ReturnType<typeof getScrimPatchArchive>['patches'][number];
