import {getOfficialStandingsAt} from './night-shift-standings';
import {playerNationality, type PlayerNationality} from './player-nationality';
import brackets from './data/official-brackets.json';
import {official} from './pro-archive';
import {proArchiveStartSeconds} from './pro-collection.mjs';
import {rankedSnapshot} from './ranked-snapshot';
import {currentTeamName, teamSlug} from './team-brand';
import {minimumProSeries, startingElo} from './team-elo.mjs';
import {tournamentMetadata} from './tournament-tiers';

/* The Pro Hub's Rankings tab: tournament Elo as it stood on any ranking date, so the table can step back
   through earlier weeks and patches. Elo is replayed from the archive up to the end of that day
   (getOfficialStandingsAt), so past rankings need no stored history. */

export const rankingRegions = ['NA', 'EU'] as const;
export type RankingRegion = typeof rankingRegions[number];

const day = 24 * 60 * 60;
const isoDay = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
const endOfDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / 1000 + day - 1;

type Patch = {id: string; name: string; start: number; end: number};
/** Published patches over the archive's span, newest first; each runs until the next one is released. */
function archivePatches(now: number): Patch[] {
  const published = rankedSnapshot.patches.filter(patch => patch.id !== 'unknown')
    .map(patch => ({...patch, start: Date.parse(patch.id) / 1000}))
    .sort((a, b) => a.start - b.start);
  return published.map((patch, index) => ({...patch, end: (published[index + 1]?.start ?? now + day) - 1}))
    .filter(patch => patch.end >= proArchiveStartSeconds)
    .reverse();
}

export type RankingDate = {date: string; patch: string};

/** The patch live at the end of a day (or now, for today). */
function patchOn(patches: Patch[], date: string, now: number) {
  const end = Math.min(endOfDay(date), now);
  return patches.find(entry => entry.start <= end && end <= entry.end);
}
export type RankingPatch = {id: string; name: string; dates: string[]};

/* Ranking dates, as on HLTV: every Monday, plus each patch's last day (so a short patch still has one)
   and today. Each belongs to the patch that was live at the end of that day. */
export function rankingCalendar(now: number): {patches: RankingPatch[]; dates: RankingDate[]; patchOn: (date: string) => string | undefined} {
  const patches = archivePatches(now);
  const today = isoDay(now);
  const days = new Set<string>([today]);
  const firstMonday = proArchiveStartSeconds + ((8 - new Date(proArchiveStartSeconds * 1000).getUTCDay()) % 7) * day;
  for (let time = firstMonday; time <= now; time += 7 * day) days.add(isoDay(time));
  for (const patch of patches) if (patch.end < now) days.add(isoDay(patch.end));
  const dates = [...days].filter(date => endOfDay(date) >= proArchiveStartSeconds).sort().flatMap(date => {
    const patch = patchOn(patches, date, now);
    return patch ? [{date, patch: patch.id}] : [];
  });
  return {
    dates,
    patchOn: date => patchOn(patches, date, now)?.id,
    patches: patches.map(({id, name}) => ({id, name, dates: dates.filter(entry => entry.patch === id).map(entry => entry.date).reverse()}))
      .filter(patch => patch.dates.length),
  };
}

export type RankedPlayer = {name: string; accountId?: number; nationality?: PlayerNationality};
export type RankedTeam = {
  rank: number; name: string; rating: number; wins: number; losses: number;
  /** Places gained since the previous ranking date (negative when it fell); null when it wasn't ranked then. */
  movement: number | null;
  champion: boolean;
  roster: RankedPlayer[];
};

type Game = typeof official[number];
const gamesOldestFirst: Game[] = [...official].sort((a, b) => a.startTime - b.startTime);

/* A team's lineup as of a moment: the players it fielded in its latest official game by then. */
function rosterAt(team: string, time: number): RankedPlayer[] {
  const latest = gamesOldestFirst.findLast(game => game.startTime <= time && Object.values(game.event.teamNames).includes(team));
  if (!latest) return [];
  const side = Number(Object.entries(latest.event.teamNames).find(([, name]) => name === team)?.[0]);
  return latest.players.filter(player => player.team === side).map(player => ({
    name: player.name, accountId: player.accountId ?? undefined, nationality: playerNationality(player.accountId ?? undefined),
  }));
}

/** The ranking for a region on a date, with each team's movement since the date before it. */
export function rankingOn(region: RankingRegion, date: string, previous: string | undefined, now: number) {
  const standingAt = (on: string) => getOfficialStandingsAt(Math.min(endOfDay(on), now));
  const {standings, titles} = standingAt(date);
  const standing = standings.find(entry => entry.region === region);
  const before = previous ? standingAt(previous).standings.find(entry => entry.region === region)?.teams.map(team => team.name) : undefined;
  const time = Math.min(endOfDay(date), now);
  // The reigning champion on that date: the latest title won by then. (The stored list of earlier titles
  // reaches past older dates, so the standing's own champion can be one crowned later.)
  const champion = titles.filter(title => title.region === region && title.date && title.date <= date)
    .sort((a, b) => b.edition - a.edition)[0] ?? null;
  const teams: RankedTeam[] = (standing?.teams ?? []).map((team, index) => {
    const earlier = before?.indexOf(team.name) ?? -1;
    return {
      rank: index + 1, name: team.name, rating: team.rating, wins: team.wins, losses: team.losses,
      movement: before && earlier >= 0 ? earlier - index : null,
      champion: champion?.name === team.name,
      roster: rosterAt(team.name, time),
    };
  });
  return {teams, champion};
}

/** Maps each side had won in a series by the time it was decided. */
function seriesScore(game: Game, team: string, time: number): [number, number] | undefined {
  const id = game.event.series?.id;
  if (!id) return undefined;
  const maps = official.filter(entry => entry.event.series?.id === id && entry.event.name === game.event.name
    && entry.startTime + entry.duration <= time && (entry.winner === 0 || entry.winner === 1));
  const own = maps.filter(entry => currentTeamName(entry.event.teamNames[entry.winner as 0 | 1] ?? '') === team).length;
  return [own, maps.length - own];
}

/* Bracket series are timed as the rating replay times them: from the scheduled start, each map adding
   its duration; the series is decided at its last map. So the bracket whose decider lands on a rating
   change's time is the series behind it. */
const bracketDeciders = brackets.flatMap(bracket => {
  const start = bracket.scheduledAt ?? Date.parse(`${bracket.scheduled}T23:59:59Z`) / 1000;
  if (!bracket.name || !Number.isFinite(start) || !bracket.games.length) return [];
  const games = [...bracket.games].sort((a, b) => a.game - b.game);
  const teams = bracket.teams.map(currentTeamName);
  const wins = [0, 1].map(side => games.filter(game => game.winner === side + 1).length);
  return [{teams, wins, start, end: start + games.reduce((total, game) => total + (('duration' in game ? game.duration : 0) ?? 0), 0),
    event: bracket.name, stage: bracket.stage, tier: tournamentMetadata(bracket.sourceUrl ?? '').tier}];
});
function bracketSeries(team: string, opponent: string, time: number) {
  const match = bracketDeciders.filter(entry => entry.teams.includes(team) && entry.teams.includes(opponent)
    && entry.start - day <= time && time <= entry.end + day)
    .sort((a, b) => Math.abs(a.end - time) - Math.abs(b.end - time))[0];
  if (!match) return undefined;
  const side = match.teams.indexOf(team);
  return {event: match.event, stage: match.stage ?? undefined, tier: match.tier,
    score: [match.wins[side], match.wins[1 - side]] as [number, number]};
}

export type RankHistoryEntry = {date: string; rank: number | null; rating: number; wins: number; losses: number};
export type RatingLogEntry = {
  time: number; change: number; rating: number;
  kind: 'win' | 'loss' | 'attendance' | 'inactive';
  opponent?: string; event?: string; stage?: string; tier?: string;
  /** Maps won by the team and by its opponent, when the series is in the archive. */
  score?: [number, number];
};

/* A team's "ranking details", as of a date: where it stood on every listed ranking date up to then, and
   each Elo change behind that (series results, event attendance bonuses, inactivity decay). One replay to
   the date gives every change; ranks on earlier dates are rebuilt from those changes the way the
   standings rank teams (Elo, then name, once a team has played 5 rated series). */
export function rankingDetails(region: RankingRegion, slug: string, date: string, now: number) {
  const time = Math.min(endOfDay(date), now);
  const {standings, changes} = getOfficialStandingsAt(time);
  const standing = standings.find(entry => entry.region === region);
  const names = [...standing?.teams ?? [], ...standing?.provisional ?? []].map(team => team.name);
  const team = names.find(name => teamSlug(name) === slug);
  if (!team) return null;
  const inRegion = new Set(names);
  const regionChanges = changes.filter(change => 'team' in change ? inRegion.has(change.team)
    : inRegion.has(change.winner) && inRegion.has(change.loser)).sort((a, b) => a.time - b.time);

  const board = new Map<string, {rating: number; wins: number; losses: number}>();
  const entry = (name: string) => board.get(name) ?? board.set(name, {rating: startingElo, wins: 0, losses: 0}).get(name)!;
  const log: RatingLogEntry[] = [];
  const history: RankHistoryEntry[] = [];
  const checkpoints = [...new Set([...rankingCalendar(now).dates.map(entry => entry.date).filter(day => day < date), date])];
  let index = 0;
  for (const checkpoint of checkpoints) {
    const cutoff = Math.min(endOfDay(checkpoint), time);
    for (; regionChanges[index] && regionChanges[index].time <= cutoff; index++) {
      const change = regionChanges[index];
      if ('team' in change) {
        entry(change.team).rating += change.change;
        if (change.team === team) log.push({time: change.time, change: change.change, rating: entry(team).rating,
          kind: change.change >= 0 ? 'attendance' : 'inactive'});
        continue;
      }
      const winner = entry(change.winner), loser = entry(change.loser);
      winner.rating += change.change; winner.wins++;
      loser.rating -= change.change; loser.losses++;
      if (change.winner !== team && change.loser !== team) continue;
      const won = change.winner === team;
      const opponent = won ? change.loser : change.winner;
      const game = official.find(game => game.startTime + game.duration === change.time
        && Object.values(game.event.teamNames).map(currentTeamName).includes(opponent));
      // A series missing from the match archive was rated from its Liquipedia bracket, so take the event from there.
      const bracket = game ? undefined : bracketSeries(team, opponent, change.time);
      log.push({time: change.time, change: won ? change.change : -change.change, rating: entry(team).rating,
        kind: won ? 'win' : 'loss', opponent,
        ...game ? {event: game.event.name, stage: game.event.stage, tier: game.event.tier, score: seriesScore(game, team, change.time)}
          : bracket ?? {}});
    }
    const own = board.get(team);
    if (!own) continue;
    const ranked = [...board].filter(([, value]) => value.wins + value.losses >= minimumProSeries)
      .sort(([nameA, a], [nameB, b]) => b.rating - a.rating || nameA.localeCompare(nameB)).map(([name]) => name);
    const rank = ranked.indexOf(team);
    history.push({date: checkpoint, rank: rank >= 0 ? rank + 1 : null, rating: own.rating, wins: own.wins, losses: own.losses});
  }
  return {team, history: history.reverse(), log: log.reverse()};
}
