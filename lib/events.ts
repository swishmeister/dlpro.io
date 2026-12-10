import brackets from './data/official-brackets.json';
import structures from './data/event-brackets.json';
import prizes from './data/tournament-prizes.json';
import portal from './data/upcoming-tournaments.json';
import {eventSlug, eventTitle} from './event-links';
import {isApacEvent, prizePoolTier} from './pro-collection.mjs';
import {currentTeamName} from './team-brand';

export {eventHref, eventSlug, eventTitle} from './event-links';

/* Event pages: one per Liquipedia tournament. Upcoming and ongoing events come from the tournament portal
   (saved by the sync); every event with a bracket also gets its series from official-brackets.json, so
   past events have results and upcoming ones their schedule. Stage sub-pages (group stage, playoffs,
   qualifiers) fold into their tournament. */

export type EventStatus = 'upcoming' | 'ongoing' | 'completed';
export type EventSeries = {
  id: string; stage: string; bestOf: number;
  teams: [string, string];
  /** Maps won by each team. */
  wins: [number, number];
  /** 0 or 1 once a team has won the series. */
  winner: 0 | 1 | null;
  /** Decided, or every map played (a Bo2 can end 1–1). */
  complete: boolean;
  /** Start time in seconds, when Liquipedia gives one; otherwise only the day is known. */
  startsAt: number | null;
  date: string;
};
export type ProEvent = {
  slug: string; title: string; name: string; url: string;
  tier?: string; weekly: boolean;
  /** First and last day (YYYY-MM-DD). */
  start: string; end: string;
  prize?: string;
  /** Listed participant count, or the teams in its bracket. */
  participants?: number;
  regions: string[];
  series: EventSeries[];
};

type Bracket = {
  id: string; teams: string[]; bestOf: number; name: string; region: string; stage: string; date: string; sourceUrl: string;
  scheduled?: string; scheduledAt?: number; games: {winner: number}[];
};

const day = 24 * 60 * 60;
const regionNames: Record<string, string> = {NA: 'North America', EU: 'Europe'};
const portalRegions: Record<string, string> = {'North America': 'NA', Europe: 'EU', CIS: 'EU'};
const usd = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD', maximumFractionDigits: 0});


function seriesOf(bracket: Bracket): EventSeries {
  const wins: [number, number] = [0, 0];
  for (const game of bracket.games) if (game.winner === 1 || game.winner === 2) wins[game.winner - 1]++;
  const needed = Math.ceil(bracket.bestOf / 2);
  return {
    id: bracket.id, stage: bracket.stage, bestOf: bracket.bestOf,
    teams: [currentTeamName(bracket.teams[0]) as string, currentTeamName(bracket.teams[1]) as string],
    wins, winner: wins[0] >= needed ? 0 : wins[1] >= needed ? 1 : null,
    complete: wins[0] >= needed || wins[1] >= needed || wins[0] + wins[1] >= bracket.bestOf,
    startsAt: bracket.scheduledAt ?? null, date: bracket.scheduled ?? bracket.date,
  };
}
const seriesTime = (series: EventSeries) => series.startsAt ?? Date.parse(`${series.date}T00:00:00Z`) / 1000;

function buildEvents(): ProEvent[] {
  const events = new Map<string, ProEvent>();
  for (const bracket of brackets as Bracket[]) {
    const title = eventTitle(bracket.sourceUrl);
    if (!title || isApacEvent(bracket) || bracket.teams.length !== 2) continue;
    const event = events.get(title) ?? {
      slug: eventSlug(title), title, name: bracket.name, url: `https://liquipedia.net/deadlock/${title.replaceAll(' ', '_')}`,
      weekly: /^Deadlock Night Shift\//.test(title), start: bracket.date, end: bracket.date, regions: [], series: [],
    };
    const series = seriesOf(bracket);
    event.series.push(series);
    if (series.date < event.start) event.start = series.date;
    if (series.date > event.end) event.end = series.date;
    if (regionNames[bracket.region] && !event.regions.includes(bracket.region)) event.regions.push(bracket.region);
    events.set(title, event);
  }
  for (const event of events.values()) {
    const prize = (prizes as Record<string, {prizePoolUsd: number; format?: string}>)[event.title];
    if (prize) {
      event.prize = usd.format(prize.prizePoolUsd);
      event.tier = prizePoolTier(prize.prizePoolUsd, prize.format);
    }
    event.participants = new Set(event.series.flatMap(series => series.teams)).size || undefined;
    // Night Shift runs the same edition in both regions; name each after its region.
    if (event.weekly && event.regions.length === 1) event.name = `Deadlock ${event.name} - ${regionNames[event.regions[0]]}`;
  }
  // The portal's listing is the newer word on names, dates, prize pools and tiers.
  for (const listed of portal) {
    const existing = events.get(listed.title);
    events.set(listed.title, {
      slug: eventSlug(listed.title), title: listed.title, name: listed.name, url: listed.url,
      tier: listed.tier ?? existing?.tier, weekly: listed.weekly, start: listed.start, end: listed.end,
      prize: listed.prize ?? existing?.prize, participants: listed.participants ?? existing?.participants,
      regions: [...new Set(listed.locations.flatMap(place => portalRegions[place] ? [portalRegions[place]] : []))],
      series: existing?.series ?? [],
    });
  }
  for (const event of events.values()) event.series.sort((a, b) => seriesTime(a) - seriesTime(b) || a.id.localeCompare(b.id));
  return [...events.values()].sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}

const allEvents = buildEvents();

export function eventStatus(event: ProEvent, now: number): EventStatus {
  const today = new Date(now * 1000).toISOString().slice(0, 10);
  // An event is over on its last day once every series is decided, or once its last day has passed.
  if (event.end < today || (event.end === today && event.series.length > 0 && event.series.every(series => series.complete))) return 'completed';
  return event.start <= today ? 'ongoing' : 'upcoming';
}

export const findEvent = (slug: string) => allEvents.find(event => event.slug === slug);
/** Every tournament with a page, for the site search. */
export const listEvents = () => allEvents;

/** Events still to finish, soonest first: those under way, then the ones coming up. */
export function eventsAhead(now: number) {
  return allEvents.map(event => ({event, status: eventStatus(event, now)}))
    .filter(({status}) => status !== 'completed')
    .sort((a, b) => Number(b.status === 'ongoing') - Number(a.status === 'ongoing') || a.event.start.localeCompare(b.event.start));
}

/** The tournaments that have finished, most recently ended first. */
export function eventsPast(now: number) {
  return allEvents.filter(event => eventStatus(event, now) === 'completed')
    .sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start));
}

/** The team that won the event's final, once it has been played. */
export function eventWinner(event: ProEvent) {
  const final = event.series.findLast(series => series.stage === 'Finals' && series.winner !== null);
  return final ? final.teams[final.winner!] : undefined;
}

/* A series stays pending this long after it was due to start, so one being played now isn't dropped; one
   that never got a result (a listing Liquipedia left behind) falls off after that. */
const startedGrace = 12 * 60 * 60;
/** Whether a series is still to be played (or under way) as of now. */
export const seriesPending = (series: EventSeries, now: number) => !series.complete
  && (series.startsAt ?? Date.parse(`${series.date}T00:00:00Z`) / 1000 + day) + startedGrace >= now;
/** Whether a series is being played right now: started, within the grace period, and undecided. */
export const seriesLive = (series: EventSeries, now: number) => series.startsAt !== null && series.startsAt <= now && seriesPending(series, now);
/** The series worth listing: played (in full or in part), or still to come. */
export const listedSeries = (event: ProEvent, now: number) => event.series
  .filter(series => series.complete || series.wins[0] + series.wins[1] > 0 || seriesPending(series, now));

/* An event's format as Liquipedia draws it, saved by the sync even before any team is placed: brackets
   round by round, group tables and their match days. Slots without a team are null (TBD). */
export type StageMatch = {
  key: string; teams: [string | null, string | null]; wins: [number, number]; bestOf: number;
  winner: 0 | 1 | null; complete: boolean; date?: string; startsAt?: number; header?: string;
};
export type BracketStage = {kind: 'bracket'; title: string; layout: string; rounds: {round: number; header?: string; matches: StageMatch[]}[]};
export type MatchlistStage = {kind: 'matchlist'; title: string; matches: StageMatch[]};
export type StandingsStage = {kind: 'standings'; title: string; places: number; advance: [number, number][]};
export type EventStage = BracketStage | MatchlistStage | StandingsStage;

type RawMatch = Omit<StageMatch, 'winner' | 'complete' | 'teams'> & {teams: (string | null)[]; wins: number[]; winner?: number};
type RawStage = {kind: string; title: string; layout?: string; places?: number; advance?: number[][];
  matches?: RawMatch[]; rounds?: {round: number; header?: string; matches: RawMatch[]}[]};

const canonical = (team: string | null) => team ? currentTeamName(team) as string ?? team : null;
function stageMatch(raw: RawMatch): StageMatch {
  const needed = Math.ceil(raw.bestOf / 2);
  const wins: [number, number] = [raw.wins[0] ?? 0, raw.wins[1] ?? 0];
  // A walkover names its winner; otherwise the maps decide it.
  const winner = raw.winner === 0 || raw.winner === 1 ? raw.winner : wins[0] >= needed ? 0 : wins[1] >= needed ? 1 : null;
  return {
    ...raw, wins, winner,
    teams: [canonical(raw.teams[0] ?? null), canonical(raw.teams[1] ?? null)],
    complete: winner !== null || wins[0] + wins[1] >= raw.bestOf,
  };
}

/** The stages of an event, page by page (group stage before playoffs), or [] when the sync has none. */
export function eventStructure(title: string): EventStage[] {
  const pages = (structures as unknown as Record<string, {page: string; stages: RawStage[]}[]>)[title] ?? [];
  return pages.flatMap(({stages}) => stages.map((stage): EventStage => {
    if (stage.kind === 'bracket') return {kind: 'bracket', title: stage.title, layout: stage.layout ?? '',
      rounds: (stage.rounds ?? []).map(round => ({...round, matches: round.matches.map(stageMatch)}))};
    if (stage.kind === 'standings') return {kind: 'standings', title: stage.title, places: stage.places ?? 0,
      advance: (stage.advance ?? []).map(([from, to]) => [from, to] as [number, number])};
    return {kind: 'matchlist', title: stage.title, matches: (stage.matches ?? []).map(stageMatch)};
  }));
}
