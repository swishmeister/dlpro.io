import type {HomeBoxId, HomeBoxSpan, HomeSeries} from './home-boxes';
import {getOfficialStandingsAt} from './night-shift-standings';
import {currentTeamName} from './team-brand';
import {startingElo} from './team-elo.mjs';
import {packRows} from './home-layout';

/* How the home page decides which result is the story of the day. Each finished series gets a score from
   the rules below; the highest one is the featured result. Tune the weights here. */
export const resultWeights = {
  /** Points for the event's tier. */
  tier: {S: 30, A: 20, B: 10} as Record<string, number>,
  /** Points for a series in an event's final. */
  finals: 15,
  /** Points per percentage point the winner's chance (Elo before the series) was below 50%. */
  upsetPerPoint: 2,
  /** Points per title in a Night Shift title streak that the loss ended. */
  titleStreakPer: 10,
  /** Points per series in a win streak that the loss ended, from this many series up. */
  seriesStreakPer: 3,
  minSeriesStreak: 5,
  /** The most points a broken streak can add. */
  streakCap: 80,
  /** A result's score halves every this many days. */
  halfLifeDays: 2,
  /** Results older than this aren't considered. */
  maxAgeDays: 7,
};

export type ResultStory = {
  score: number;
  /** The winner's chance to win the series, by Elo before it (0–1), when the series was rated. */
  winChance: number | null;
  /** The streak the loss ended. */
  endedStreak: {team: string; count: number; unit: 'title' | 'series'} | null;
};

type RatedSeries = {time: number; winner: string; loser: string; winChance: number; loserStreak: number};
type Title = {region: string; edition: number; name: string};

const day = 24 * 60 * 60;
let cached: {now: number; series: RatedSeries[]; titles: Title[]} | null = null;

/** Every rated series with each side's Elo going into it, replayed from the rating changes. */
function ratingReplay(now: number) {
  if (cached?.now === now) return cached;
  const {changes, titles} = getOfficialStandingsAt(now);
  const rating = new Map<string, number>();
  const streak = new Map<string, number>();
  const ratingOf = (team: string) => rating.get(team) ?? startingElo;
  const series: RatedSeries[] = [];
  for (const change of [...changes].sort((a, b) => a.time - b.time)) {
    if ('team' in change) {
      rating.set(change.team, ratingOf(change.team) + change.change);
      continue;
    }
    const winner = ratingOf(change.winner), loser = ratingOf(change.loser);
    series.push({time: change.time, winner: change.winner, loser: change.loser,
      winChance: 1 / (1 + 10 ** ((loser - winner) / 400)), loserStreak: streak.get(change.loser) ?? 0});
    rating.set(change.winner, winner + change.change);
    rating.set(change.loser, loser - change.change);
    streak.set(change.winner, (streak.get(change.winner) ?? 0) + 1);
    streak.set(change.loser, 0);
  }
  cached = {now, series, titles};
  return cached;
}

const edition = (name: string) => Number(/Night Shift #(\d+)/i.exec(name)?.[1]) || null;

/** The Night Shift titles in a row the loser held, if this series knocked it out of the next edition. */
function endedTitleStreak(entry: HomeSeries, loser: string, all: HomeSeries[], titles: Title[]) {
  const number = edition(entry.event.name);
  if (!number) return 0;
  const champion = titles.find(title => title.edition === number && title.name !== loser);
  if (!champion) return 0;
  const region = champion.region;
  // Only the loser's last series of the event knocked it out.
  const later = all.some(other => other.event.slug === entry.event.slug && other.time > entry.time
    && other.series.teams.some(team => currentTeamName(team) === loser));
  if (later) return 0;
  let count = 0;
  while (titles.some(title => title.region === region && title.edition === number - count - 1 && title.name === loser)) count++;
  return count;
}

/** Scores a finished series as the home page's featured result. */
export function scoreResult(entry: HomeSeries, all: HomeSeries[], now: number): ResultStory {
  const {series, event} = entry;
  const w = resultWeights;
  const winner = currentTeamName(series.teams[series.winner ?? 0]);
  const loser = currentTeamName(series.teams[series.winner === 0 ? 1 : 0]);
  const {series: rated, titles} = ratingReplay(now);
  const match = rated.filter(item => item.winner === winner && item.loser === loser && Math.abs(item.time - entry.time) < 2 * day)
    .sort((a, b) => Math.abs(a.time - entry.time) - Math.abs(b.time - entry.time))[0];

  let points = (event.tier ? w.tier[event.tier[0]] ?? 0 : 0) + (series.stage === 'Finals' ? w.finals : 0);
  const winChance = match?.winChance ?? null;
  if (winChance !== null && winChance < .5) points += (50 - winChance * 100) * w.upsetPerPoint;

  let endedStreak: ResultStory['endedStreak'] = null;
  const titleStreak = endedTitleStreak(entry, loser, all, titles);
  if (titleStreak >= 2) endedStreak = {team: loser, count: titleStreak, unit: 'title'};
  else if (match && match.loserStreak >= w.minSeriesStreak) endedStreak = {team: loser, count: match.loserStreak, unit: 'series'};
  if (endedStreak) {
    const per = endedStreak.unit === 'title' ? w.titleStreakPer : w.seriesStreakPer;
    points += Math.min(endedStreak.count * per, w.streakCap);
  }

  const ageDays = Math.max(0, now - entry.time) / day;
  return {score: points * .5 ** (ageDays / w.halfLifeDays), winChance, endedStreak};
}

/** The highest-scoring recent result, with why it scored. */
export function topResult(finished: HomeSeries[], all: HomeSeries[], now: number) {
  const recent = finished.filter(entry => entry.time >= now - resultWeights.maxAgeDays * day);
  return recent.map(entry => ({...entry, story: scoreResult(entry, all, now)}))
    .sort((a, b) => b.story.score - a.story.score || b.time - a.time)[0] ?? null;
}

/* Box importance: every box gets a score, and from it a tier: headline, mid or minor. Each tier has widths
   it can take in a 12-column grid, each with a cost (0 for its natural width). packRows picks the layout with
   every row full at the lowest total cost, where showing a box ahead of a higher-scored one and leaving
   gaps also cost. Tune the weights here. */
export const boxWeights = {
  /** The upcoming matches list, by its first entry: a series being played now, one starting within a day, or
      one further off; plus tierShare of its event's tier points (resultWeights.tier). Always below recent results. */
  upcomingMatches: {live: 24, today: 20, later: 12, tierShare: .1},
  /** A new patch ranks first for patchDayHours; its score starts at fresh and halves every halfLifeDays,
      down to the floor, so it stays a headline (80+) for about a day. */
  patchNotes: {fresh: 100, floor: 15, halfLifeDays: 3, patchDayHours: 24},
  recentResults: 30,
  teamRankings: 25,
  proMeta: 20,
  rankedMeta: 20,
  /** Boxes scoring at least this are headlines (the top box always is), up to maxHeadlines. */
  headline: 80,
  maxHeadlines: 3,
  /** Boxes scoring at least this are mid boxes. */
  mid: 25,
  /** Widths each tier can take, in grid columns, and what each costs the layout. */
  spans: {
    /** The #1 box. */
    lead: [{span: 12, cost: 0}],
    headline: [{span: 8, cost: 0}, {span: 12, cost: 2}],
    mid: [{span: 6, cost: 0}, {span: 4, cost: 1}, {span: 8, cost: 1.5}],
    minor: [{span: 4, cost: 0}, {span: 6, cost: 1}, {span: 3, cost: 1}],
    /** Short lists (compactBoxes) that read fine narrow: a quarter row, or a third. */
    compact: [{span: 3, cost: 0}, {span: 4, cost: 1}],
  },
  /** Boxes that take the compact widths unless they are the #1 box or a headline. */
  compactBoxes: ['team-rankings', 'pro-meta', 'ranked-meta'] as HomeBoxId[],
  /** Cost per higher-scored box a box is shown ahead of. */
  outOfOrder: .75,
  /** Cost per empty grid column. */
  gap: 2,
  /** Columns in the desktop grid. */
  columns: 12,
};

type BoxInputs = {
  upcomingMatches: HomeSeries[];
  featuredResult: (HomeSeries & {story?: ResultStory}) | null;
  recentResults: HomeSeries[];
  rankings: unknown[];
  proMeta: unknown;
  rankedMeta: unknown;
  patches: {id: string}[];
};

/** Each box's importance; null when it has nothing to show. */
export function boxScores(data: BoxInputs, now: number): Record<HomeBoxId, number | null> {
  const w = boxWeights;
  const match = data.upcomingMatches[0];
  const u = w.upcomingMatches;
  const matchScore = match ? (match.live ? u.live : match.time - now <= day ? u.today : u.later)
    + (match.event.tier ? (resultWeights.tier[match.event.tier[0]] ?? 0) * u.tierShare : 0) : null;
  // Freshness follows the newest entry in the patch notes, visual-only updates included: they make a patch
  // day here, though they never start a new stats batch (see visualUpdates in lib/ranked-collection.mjs).
  const latestPatch = data.patches[0] ? Date.parse(data.patches[0].id) / 1000 : NaN;
  const patchAge = Number.isNaN(latestPatch) ? Infinity : Math.max(0, now - latestPatch) / day;
  const scores: Record<HomeBoxId, number | null> = {
    'upcoming-matches': matchScore,
    'featured-result': data.featuredResult ? data.featuredResult.story?.score ?? 0 : null,
    'recent-results': data.recentResults.length ? w.recentResults : null,
    'team-rankings': data.rankings.length ? w.teamRankings : null,
    'pro-meta': data.proMeta ? w.proMeta : null,
    'ranked-meta': data.rankedMeta ? w.rankedMeta : null,
    'patch-notes': data.patches.length
      ? Math.max(w.patchNotes.floor, w.patchNotes.fresh * .5 ** (patchAge / w.patchNotes.halfLifeDays)) : null,
  };
  // Patch day: a patch ranks first for its first patchDayHours, above anything else on the page.
  if (scores['patch-notes'] !== null && patchAge * 24 < w.patchNotes.patchDayHours) {
    const others = Object.entries(scores).filter(([id]) => id !== 'patch-notes').map(([, score]) => score ?? 0);
    scores['patch-notes'] = Math.max(scores['patch-notes'], ...others) + 1;
  }
  return scores;
}

/** The boxes to show, most important first, with their sizes. */
export function rankBoxes(scores: Record<HomeBoxId, number | null>): {id: HomeBoxId; span: HomeBoxSpan; score: number}[] {
  const w = boxWeights;
  const boxes = (Object.entries(scores) as [HomeBoxId, number | null][])
    .filter((entry): entry is [HomeBoxId, number] => entry[1] !== null)
    .sort((a, b) => b[1] - a[1])
    .map(([id, score], index) => {
      const tier = index === 0 || (score >= w.headline && index < w.maxHeadlines) ? 'headline' : score >= w.mid ? 'mid' : 'minor';
      // The #1 box always spans the full width, the same size whatever it is.
      const options = index === 0 ? w.spans.lead : tier !== 'headline' && w.compactBoxes.includes(id) ? w.spans.compact : w.spans[tier];
      return {id, score, options};
    });
  return packRows(boxes, w).map(({id, score, span}) => ({id, score, span: span as HomeBoxSpan}));
}


/** A short line on why a result is featured, e.g. "Upset · 28% to win · Ends Cloud9's 10-title streak". */
export function storyLine(story: ResultStory) {
  const parts: string[] = [];
  if (story.winChance !== null && story.winChance < .4) parts.push(`Upset · ${Math.round(story.winChance * 100)}% to win`);
  if (story.endedStreak) {
    const {team, count, unit} = story.endedStreak;
    parts.push(unit === 'title' ? `Ends ${team}'s ${count}-title streak` : `Ends ${team}'s ${count}-series win streak`);
  }
  return parts.join(' · ');
}
