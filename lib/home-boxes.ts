import {boxScores, rankBoxes, storyLine, topResult} from './home-ranking';
import {listEvents, seriesLive, seriesPending, type EventSeries, type ProEvent} from './events';
import {streamFor} from './live-streams';
import {draftHeroHref} from './draft-filters';
import {byPresence, defaultDraftTiers, draftRows} from './draft-rows';
import {draftGames, draftHeroes, draftPatches} from './draft-stats';
import {countRankedMatches, rankHeroes, rankHeroTiers} from './ranked';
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
  return [...live, ...next].slice(0, 16);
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

/** A hero in a home meta list, with its two rates (null when unknown). */
/** value: a rate (shown as a percent), a label such as a tier letter, or null when unknown. */
type HomeMetaStat = {label: string; value: number | string | null};
/** href: the hero's page, filtered to the box's sample. */
export type HomeMetaHero = {hero: {id: number; name: string; image: string}; href: string; stats: [HomeMetaStat, HomeMetaStat]};
export type HomeMeta = {games: number; heroes: HomeMetaHero[]};

/** The Drafts page's default view (the newest patch, A- and B-tier events), in its order: the heroes picked or
    banned in the most games. Pick and ban rates are out of every game shown, as on that page. */
function proMeta(): HomeMeta | null {
  const all = draftGames();
  const patch = draftPatches(all)[0];
  if (!patch) return null;
  const games = all.filter(game => game.patch === patch.id && defaultDraftTiers.includes(game.tier));
  if (!games.length) return null;
  const rate = (count: number) => count / games.length;
  // A hero opens its page's Pro tab with the same games: this patch, official A- and B-tier matches (as the Drafts page links).
  const filter = {patches: [patch.id], regions: null, tiers: defaultDraftTiers, events: null, series: null, teams: null};
  return {games: games.length, heroes: draftRows(games, draftHeroes(all)).filter(row => row.present > 0).sort(byPresence).slice(0, 10)
    .map(({hero, picked, banned}) => ({hero, href: draftHeroHref(hero.id, filter),
      stats: [{label: 'Pick', value: rate(picked)}, {label: 'Ban', value: rate(banned)}]}))};
}
/** The newest patch's ranked tier list, best first, as the ranked page works it out (bans included): each
    hero's win rate and tier letter. */
function rankedMeta(): HomeMeta | null {
  const patch = rankedSnapshot.patches.find(entry => entry.id !== 'unknown');
  if (!patch) return null;
  const matches = rankedSnapshot.matches.filter(match => match.patch === patch.id);
  const roster = [...new Map(matches.map(match => [match.hero.id, match.hero])).values()];
  const tiers = rankHeroTiers(rankHeroes(matches, rankedSnapshot.bans ?? {}), roster);
  return {games: countRankedMatches(matches),
    heroes: tiers.flatMap(({tier, heroes}) => heroes.map(({hero, winRate}) => ({hero, href: `/heroes/${hero.id}`, stats: [{label: 'Win', value: winRate},
      {label: 'Tier', value: tier}] as [HomeMetaStat, HomeMetaStat]}))).slice(0, 10)};
}

/** A patch with its Steam post and thumbnail, when known. visual: an update with no gameplay changes. */
export type HomePatch = {id: string; name: string; link?: string; image?: string; banner?: string; slides?: string[]; visual?: boolean};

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
    recentResults: finished.slice(0, 16),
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
