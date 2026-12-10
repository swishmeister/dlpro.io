import {eventsAhead, listEvents, seriesLive, seriesPending, type EventSeries, type ProEvent} from './events';
import {streamFor} from './live-streams';
import {proPatches, proPicks} from './pro-picks';
import {countRankedMatches, rankHeroes, type HeroTrend} from './ranked';
import {rankedSnapshot} from './ranked-snapshot';
import {rankingCalendar, rankingOn, type RankedTeam, type RankingRegion} from './team-ranking-history';

/* The home page is a grid of boxes. Which boxes show, in what order and at what size is set by homeLayout
   below: reorder, resize or drop entries to rotate content without touching the components. */

export type HomeBoxId = 'featured-match' | 'featured-result' | 'recent-results' | 'team-rankings'
  | 'pro-meta' | 'ranked-meta' | 'patch-notes';
/** wide spans two columns of the grid; tall spans two rows. */
export type HomeBoxSize = 'normal' | 'wide' | 'tall';

export const homeLayout: {id: HomeBoxId; size: HomeBoxSize}[] = [
  {id: 'featured-match', size: 'wide'},
  {id: 'patch-notes', size: 'normal'},
  {id: 'team-rankings', size: 'tall'},
  {id: 'featured-result', size: 'normal'},
  {id: 'recent-results', size: 'normal'},
  {id: 'pro-meta', size: 'normal'},
  {id: 'ranked-meta', size: 'normal'},
];

export type HomeSeries = {
  event: Pick<ProEvent, 'slug' | 'name' | 'tier' | 'title'>; series: EventSeries; time: number; live: boolean;
  /** Whether a live series opens the live stats page (Night Shift only: lib/live-streams.ts). */
  liveStats: boolean;
};

const day = 24 * 60 * 60;
const seriesTime = (series: EventSeries) => series.startsAt ?? Date.parse(`${series.date}T00:00:00Z`) / 1000;
const known = (series: EventSeries) => !series.teams.some(team => !team || /^tbd$/i.test(team));

function allSeries(now: number): HomeSeries[] {
  return listEvents().flatMap(event => event.series.filter(known).map(series => ({
    event: {slug: event.slug, name: event.name, tier: event.tier, title: event.title},
    series, time: seriesTime(series), live: seriesLive(series, now), liveStats: streamFor(event) !== null,
  })));
}

/** A series being played now, else the next one scheduled, else nothing. */
function featuredMatch(series: HomeSeries[], now: number): HomeSeries | null {
  const live = series.filter(entry => entry.live).sort((a, b) => b.time - a.time)[0];
  if (live) return live;
  return series.filter(entry => seriesPending(entry.series, now) && entry.time >= now - day)
    .sort((a, b) => a.time - b.time)[0] ?? null;
}

/** Finished series, newest first. */
const results = (series: HomeSeries[], now: number) => series
  .filter(entry => entry.series.complete && entry.series.winner !== null && entry.time <= now)
  .sort((a, b) => b.time - a.time || b.series.id.localeCompare(a.series.id));

const tierRank = (tier?: string) => tier ? 'SABCD'.indexOf(tier[0]) : 9;
/** The headline result: the highest-tier final of the last two weeks (latest first on a tie), else the
    highest-tier result of the last week, else the latest result of all. */
function featuredResult(finished: HomeSeries[], now: number) {
  const best = (entries: HomeSeries[]) => entries.reduce<HomeSeries | null>((top, entry) =>
    !top || tierRank(entry.event.tier) < tierRank(top.event.tier) ? entry : top, null);
  return best(finished.filter(entry => entry.series.stage === 'Finals' && entry.time >= now - 14 * day))
    ?? best(finished.filter(entry => entry.time >= now - 7 * day)) ?? finished[0] ?? null;
}

export type HomeRanking = {region: RankingRegion; teams: RankedTeam[]};
function topTeams(now: number): HomeRanking[] {
  const {dates} = rankingCalendar(now);
  const latest = dates.at(-1);
  if (!latest) return [];
  const previous = dates.at(-2)?.date;
  return (['NA', 'EU'] as const).map(region => ({region, teams: rankingOn(region, latest.date, previous, now).teams.slice(0, 5)}));
}

export type HomeMeta = {patch: string; games: number; heroes: HeroTrend[]};
function proMeta(): HomeMeta | null {
  const patch = proPatches.find(entry => entry.id !== 'unknown');
  if (!patch) return null;
  const picks = proPicks.filter(pick => pick.patch === patch.id);
  return {patch: patch.name, games: countRankedMatches(picks), heroes: rankHeroes(picks).sort((a, b) => b.presence - a.presence).slice(0, 5)};
}
function rankedMeta(): HomeMeta | null {
  const patch = rankedSnapshot.patches.find(entry => entry.id !== 'unknown');
  if (!patch) return null;
  const matches = rankedSnapshot.matches.filter(match => match.patch === patch.id);
  return {patch: patch.name, games: countRankedMatches(matches),
    heroes: rankHeroes(matches).sort((a, b) => b.score - a.score).slice(0, 5)};
}

export type HomePatch = {id: string; name: string};

export function homeData(now: number) {
  const series = allSeries(now);
  const finished = results(series, now);
  const live = eventsAhead(now).find(entry => entry.status === 'ongoing')?.event;
  return {
    featuredMatch: featuredMatch(series, now),
    featuredResult: featuredResult(finished, now),
    recentResults: finished.slice(0, 5),
    rankings: topTeams(now),
    proMeta: proMeta(),
    rankedMeta: rankedMeta(),
    patches: rankedSnapshot.patches.filter(patch => patch.id !== 'unknown').slice(0, 4) as HomePatch[],
    ongoingEvent: live ? {name: live.name, slug: live.slug} : null,
  };
}
export type HomeData = ReturnType<typeof homeData>;
