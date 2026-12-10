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
      // Official ratings at the patch's start, so standings over several patches can be replayed from the earliest.
      const baseline = getOfficialStandingsAt(start).standings.map(({region, teams, provisional}) => ({
        region, teams: [...teams, ...provisional].map(({name, rating}) => ({name, rating})),
      }));
      return {id, name, start, matches, standings: scrimStandings(matches, start, now), baseline};
    });
  // Each scrim team's current name and region, for replaying standings in the browser.
  const sideNames = new Set(scrims.matches.flatMap(match => match.sides.flatMap(side => side.name ? [side.name] : [])));
  const teams = Object.fromEntries([...sideNames].map(name => [name, {name: currentTeamName(name), region: teamRegion(name) ?? null}]));
  return {patches: archive, rankedMatchCount: countRankedMatches(ranked.matches, archive[0].id),
    context: {teams, tracked: [...trackedTeams], now}};
}

export type ScrimStanding = ReturnType<typeof scrimStandings>[number];
export type ScrimPatch = ReturnType<typeof getScrimPatchArchive>['patches'][number];
export type ScrimRatingContext = ReturnType<typeof getScrimPatchArchive>['context'];
