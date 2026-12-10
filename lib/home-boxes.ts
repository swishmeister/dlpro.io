import {boxScores, rankBoxes, storyLine, topResult} from './home-ranking';
import {listEvents, seriesLive, seriesPending, type EventSeries, type ProEvent} from './events';
import {streamFor} from './live-streams';
import {metaSummary} from './pro-meta';
import {proMetaGames} from './pro-meta-data';
import {countRankedMatches, rankHeroes, type HeroTrend} from './ranked';
import {rankedSnapshot} from './ranked-snapshot';
import {rankingCalendar, rankingOn, type RankedTeam, type RankingRegion} from './team-ranking-history';

/* The home page is a grid of boxes. Which boxes show, in what order and at what size is decided by how
   important each one is right now: see boxScores and rankBoxes in lib/home-ranking.ts. */

export type HomeBoxId = 'upcoming-matches' | 'featured-result' | 'recent-results' | 'team-rankings'
  | 'pro-meta' | 'ranked-meta' | 'patch-notes';
/** How many of the home grid's 12 columns a box spans. */
export type HomeBoxSpan = 3 | 4 | 6 | 8 | 10 | 12;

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

/** Series being played now (latest start first), then the next ones scheduled (soonest first). */
function upcomingMatches(series: HomeSeries[], now: number): HomeSeries[] {
  const live = series.filter(entry => entry.live).sort((a, b) => b.time - a.time);
  const next = series.filter(entry => !entry.live && seriesPending(entry.series, now) && entry.time >= now - day)
    .sort((a, b) => a.time - b.time);
  return [...live, ...next].slice(0, 8);
}

/** Finished series, newest first. */
const results = (series: HomeSeries[], now: number) => series
  .filter(entry => entry.series.complete && entry.series.winner !== null && entry.time <= now)
  .sort((a, b) => b.time - a.time || b.series.id.localeCompare(a.series.id));

/** The headline result: the best story of the last week (scored in lib/home-ranking.ts), else the latest
    result. storyLine says why it was picked. */
function featuredResult(finished: HomeSeries[], all: HomeSeries[], now: number) {
  const top = topResult(finished, all, now);
  if (top) return {...top, storyLine: storyLine(top.story)};
  return finished[0] ? {...finished[0], storyLine: ''} : null;
}

export type HomeRanking = {region: RankingRegion; teams: RankedTeam[]};
function topTeams(now: number): HomeRanking[] {
  const {dates} = rankingCalendar(now);
  const latest = dates.at(-1);
  if (!latest) return [];
  const previous = dates.at(-2)?.date;
  return (['NA', 'EU'] as const).map(region => ({region, teams: rankingOn(region, latest.date, previous, now).teams.slice(0, 5)}));
}

export type HomeMeta = {games: number; heroes: HeroTrend[]};
/** The newest patch's most picked pro heroes, with pick and ban rates as the Pro meta page works them out. */
function proMeta(): HomeMeta | null {
  const {games, patches, roster} = proMetaGames();
  const patch = patches[0];
  if (!patch) return null;
  const summary = metaSummary(games.filter(game => game.patch === patch.id), roster);
  return {games: summary.games, heroes: summary.trends.filter(trend => trend.games > 0)
    .sort((a, b) => b.presence - a.presence || (b.banRate ?? 0) - (a.banRate ?? 0)).slice(0, 10)};
}
function rankedMeta(): HomeMeta | null {
  const patch = rankedSnapshot.patches.find(entry => entry.id !== 'unknown');
  if (!patch) return null;
  const matches = rankedSnapshot.matches.filter(match => match.patch === patch.id);
  return {games: countRankedMatches(matches),
    heroes: rankHeroes(matches).sort((a, b) => b.score - a.score).slice(0, 10)};
}

/** A patch with its Steam post and thumbnail, when known. visual: an update with no gameplay changes. */
export type HomePatch = {id: string; name: string; link?: string; image?: string; visual?: boolean};

/** The newest patch notes: gameplay patches and visual-only updates together, newest first. */
function patchNotes(): HomePatch[] {
  return [
    ...rankedSnapshot.patches.filter(patch => patch.id !== 'unknown'),
    ...(rankedSnapshot.updates ?? []).map(update => ({...update, visual: true})),
  ].sort((a, b) => Date.parse(b.id) - Date.parse(a.id)).slice(0, 4);
}

export function homeData(now: number) {
  const series = allSeries(now);
  const finished = results(series, now);
  const boxes = {
    upcomingMatches: upcomingMatches(series, now),
    featuredResult: featuredResult(finished, series, now),
    recentResults: finished.slice(0, 8),
    rankings: topTeams(now),
    proMeta: proMeta(),
    rankedMeta: rankedMeta(),
    patches: patchNotes(),
  };
  return {
    ...boxes,
    layout: rankBoxes(boxScores(boxes, now)),
  };
}
export type HomeData = ReturnType<typeof homeData>;
