export type RankedItem = {
  id: number;
  index: number;
  name: string;
  time: number;
  slot: string;
  image: string;
  soldTime: number | null;
  flags: number;
  /** The hero ability this item is imbued to, when it is. */
  imbue?: number | null;
};

type RankedAbility = {id: number; slot: number; name: string; image: string};
export type RankedSkill = RankedAbility & {index: number; time: number; tier: number | null};
export type RankedHero = {id: number; name: string; image: string};
type Source = {key: string; name: string};
type SourceSample = {time: number; total: number; values: number[]};

export type RankedTelemetry = {
  damageSources: Source[];
  damageSourceTimeline: SourceSample[];
  timelineVerified: boolean;
  soulSources: Source[];
  soulSourceTimeline: SourceSample[];
  soulsEarned: number | null;
};

export type RankedScoreboardPlayer = {
  accountId: number;
  slot: number;
  team: number;
  name: string;
  hero: string;
  heroId?: number;
  image: string;
  mvp: boolean;
  netWorth: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  damage: number | null;
  objectiveDamage: number | null;
  healing: number | null;
  items?: RankedItem[];
};

export type RankedScoreboard = {
  winner: number | null;
  players: RankedScoreboardPlayer[];
};

export type RankedMatchDetails = {
  scoreboard: RankedScoreboard;
  timelines: Record<number, RankedTelemetry | undefined>;
};

export type RankedMatch = {
  id: string;
  matchId: string;
  accountId: number;
  patch: string;
  playedAt: string;
  player: string;
  hero: RankedHero;
  won: boolean;
  mvp?: boolean;
  kda: [kills: number | null, deaths: number | null, assists: number | null];
  netWorth: number | null;
  heroDamage: number | null;
  objectiveDamage?: number | null;
  /** Missing on matches collected before healing was stored. */
  healing?: number | null;
  topObjectiveDamage?: number | null;
  leadingStats?: import('./match-leaders.mjs').LeaderStat[];
  build: {
    duration: number;
    items: RankedItem[];
    skills: RankedSkill[];
    abilities: RankedAbility[];
  };
};

export type RankedSnapshot = {
  start: string;
  end: string;
  roster: {id: number; name: string}[];
  patches: {id: string; name: string}[];
  matches: RankedMatch[];
};

export function countRankedMatches(matches: readonly Pick<RankedMatch, 'matchId' | 'patch'>[], patch?: string) {
  const ids = new Set<string>();
  for (const match of matches) {
    if (patch === undefined || match.patch === patch) ids.add(match.matchId);
  }
  return ids.size;
}

export function isNewPatch(matchCount: number) {
  return matchCount < 100;
}

export type HeroTrend = {
  hero: RankedHero;
  games: number;
  wins: number;
  presence: number;
  recentPresence: number;
  winRate: number;
  score: number;
};

const rankedHeroTiers = ['S', 'A', 'B', 'C', 'D'] as const;
type RankedHeroTier = typeof rankedHeroTiers[number];
type HeroTierEntry = Pick<HeroTrend, 'hero' | 'games' | 'presence'> & {winRate: number | null};
type HeroTierGroup = {
  tier: RankedHeroTier | 'F' | 'U';
  heroes: HeroTierEntry[];
};

export const heroTierRules = {
  minimumPicks: 5,
  maxSTierSize: 4,
  dTierCutoff: 0.45,
};

export const heroTrendRules = {
  recentMatchFraction: 0.45,
  recentPresenceWeight: 35,
  overallPresenceWeight: 10,
  winRateWeight: 55,
};

export function rankHeroTiers(trends: readonly HeroTrend[], roster: readonly RankedHero[]): HeroTierGroup[] {
  if (!trends.length) return [];

  const {minimumPicks, maxSTierSize, dTierCutoff} = heroTierRules;
  const ranked = trends.filter(({games, winRate}) => games >= minimumPicks && winRate >= dTierCutoff)
    .sort(compareHeroTrends);
  const average = ranked.reduce((sum, {score}) => sum + score, 0) / Math.max(1, ranked.length);
  const spread = ranked[0]?.score === ranked.at(-1)?.score ? 0
    : Math.sqrt(ranked.reduce((sum, {score}) => sum + (score - average) ** 2, 0) / ranked.length);
  const groups: Record<RankedHeroTier, HeroTrend[]> = {S: [], A: [], B: [], C: [], D: []};

  for (const entry of ranked) {
    // Treat equal scores as midrange and reserve S for scores well above the patch average.
    const distance = spread > 0 ? (entry.score - average) / spread : 0;
    if (distance >= 1.5 && groups.S.length < maxSTierSize) groups.S.push(entry);
    else if (distance >= 0.5) groups.A.push(entry);
    else if (distance >= -0.5) groups.B.push(entry);
    else groups.C.push(entry);
  }
  groups.D = trends.filter(({games, winRate}) => games >= minimumPicks && winRate < dTierCutoff)
    .sort(compareHeroTrends);

  const unpicked = new Map(roster.map(hero => [hero.id, hero]));
  for (const {hero} of trends) unpicked.delete(hero.id);
  const unpickedHeroes = [...unpicked.values()].sort((a, b) => a.name.localeCompare(b.name))
    .map(hero => ({hero, games: 0, presence: 0, winRate: null}));

  return [
    ...rankedHeroTiers.map(tier => ({tier, heroes: groups[tier]})),
    {tier: 'F', heroes: unpickedHeroes},
    {tier: 'U', heroes: trends.filter(({games}) => games < minimumPicks).sort(compareHeroTrends)},
  ];
}

export function rankedInventoryAt(match: RankedMatch, time = match.build.duration) {
  return match.build.items.filter(item => item.time <= time && (!item.soldTime || item.soldTime > time));
}

function compareHeroTrends(a: HeroTrend, b: HeroTrend) {
  return b.score - a.score || b.games - a.games || b.winRate - a.winRate || a.hero.name.localeCompare(b.hero.name);
}

/** The part of a match row that hero pick stats need; pro picks are trimmed to this. */
export type HeroPick = Pick<RankedMatch, 'matchId' | 'patch' | 'playedAt' | 'hero' | 'won'>;

export function rankHeroes(matches: readonly HeroPick[]): HeroTrend[] {
  const {recentMatchFraction, recentPresenceWeight, overallPresenceWeight, winRateWeight} = heroTrendRules;
  const gamesByPatch = new Map<string, Map<string, number>>();
  for (const {patch, matchId, playedAt} of matches) {
    const games = gamesByPatch.get(patch) ?? new Map<string, number>();
    if (!games.has(matchId)) games.set(matchId, Date.parse(playedAt));
    gamesByPatch.set(patch, games);
  }

  const recentMatchIds = new Set<string>();
  for (const games of gamesByPatch.values()) {
    const newest = [...games].sort(([idA, timeA], [idB, timeB]) => timeB - timeA || Number(idB) - Number(idA))
      .slice(0, Math.ceil(games.size * recentMatchFraction));
    for (const [id] of newest) recentMatchIds.add(id);
  }

  const totals = new Map<number, {hero: RankedHero; games: number; wins: number; recentGames: number}>();
  let recentTotal = 0;

  for (const match of matches) {
    const sample = totals.get(match.hero.id) ?? {hero: match.hero, games: 0, wins: 0, recentGames: 0};
    sample.games++;
    sample.wins += Number(match.won);
    if (recentMatchIds.has(match.matchId)) {
      sample.recentGames++;
      recentTotal++;
    }
    totals.set(match.hero.id, sample);
  }

  if (totals.size === 0) return [];
  const samples = [...totals.values()];
  const mostPlayed = Math.max(...samples.map(sample => sample.games));
  const mostPlayedRecently = Math.max(...samples.map(sample => sample.recentGames));

  return samples.map(({hero, games, wins, recentGames}) => {
    const winRate = wins / games;
    const presence = games / matches.length;
    const recentPresence = recentGames / recentTotal;
    const score = overallPresenceWeight * (games / mostPlayed)
      + recentPresenceWeight * (recentGames / mostPlayedRecently) + winRateWeight * winRate;
    return {hero, games, wins, presence, recentPresence, winRate, score};
  }).sort(compareHeroTrends);
}
