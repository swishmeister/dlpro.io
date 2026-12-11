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
  /** region: the player's, from their latest event (added at build time; see withPlayerRegions). */
  roster: {id: number; name: string; region?: string}[];
  /** link: the Steam post; image: its 16:9 thumbnail; banner: its wide 1920×622 title image; slides: the
      images in its text. */
  patches: {id: string; name: string; link?: string; image?: string; banner?: string; slides?: string[]}[];
  /** Visual-only updates, newest first: listed with the patch notes, but never a patch of their own
      (their matches stay with the patch before them). Missing from snapshots saved before they were listed. */
  updates?: {id: string; name: string; link?: string; image?: string; banner?: string; slides?: string[]}[];
  matches: RankedMatch[];
  /** Match id to the heroes banned in it, for matches whose bans the Deadlock API could read.
      Missing from snapshots saved before bans were collected. */
  bans?: RankedBans;
};

export type RankedBans = Record<string, number[]>;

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
  /** Pick rate: the share of the sample's matches this hero was in. */
  presence: number;
  /** Pick rate over the newest matches of each patch. */
  recentPresence: number;
  winRate: number;
  /** The win rate the score uses: the record padded with average games, so bigger samples count for more. */
  scoredWinRate: number;
  /** Share of the sample's matches with known bans in which this hero was banned; null when too few have bans. */
  banRate: number | null;
  /** Matches that banned this hero (0 when bans don't count). */
  bans: number;
  /** 50 is an average hero in the sample; every 10 points is one standard deviation better. */
  score: number;
};

const rankedHeroTiers = ['S', 'A', 'B', 'C', 'D'] as const;
type RankedHeroTier = typeof rankedHeroTiers[number];
type HeroTierEntry = Pick<HeroTrend, 'hero' | 'games' | 'presence'> & {winRate: number | null; banRate: number | null};
type HeroTierGroup = {
  tier: RankedHeroTier | 'F' | 'U';
  heroes: HeroTierEntry[];
};

export const heroTierRules = {
  minimumPicks: 5,
  /** The share of ranked heroes that ends in each tier, best first; the shares add up to 1. */
  tierShares: {S: 0.1, A: 0.2, B: 0.35, C: 0.2, D: 0.15} satisfies Record<RankedHeroTier, number>,
};

export const heroTrendRules = {
  /** Score weights, in percent. Each part is measured in standard deviations from the sample's average hero,
      so the weights set how much each part matters. Without enough ban data, the ban weight moves to pick rate. */
  winRateWeight: 60,
  pickRateWeight: 25,
  banRateWeight: 15,
  /** Each hero's win rate is scored as if it had this many extra games at the sample's average win rate,
      so a strong record counts for more the more games back it up: 65 wins in 100 games outranks 7 in 10.
      Most of the spread in tracked heroes' win rates is sample noise, which is why the padding is large. */
  winRatePriorGames: 50,
  /** Pick rate leans on the newest matches of each patch: this share of matches, at this share of the pick rate. */
  recentMatchFraction: 0.45,
  recentPickShare: 0.75,
  /** Ban rate counts only when at least this many of the sample's matches have known bans. */
  minimumBanMatches: 20,
  /** Whether heroes that were banned but never picked are ranked too, and bans count toward a hero's
      appearances for the tier list's minimum. */
  countBans: false,
  /** The tier for heroes nobody picked: F (a verdict) or U (unranked: no games to judge them by). */
  unpickedTier: 'F' as 'F' | 'U',
  /** Appearances a hero needs to be ranked into a tier (picks, plus bans when they count). */
  minimumPicks: heroTierRules.minimumPicks,
};
export type HeroTrendRules = typeof heroTrendRules;

/* Pro play: bans are the clearest sign of what teams fear, so ban rate counts most. Pro samples are small,
   so win rate (the noisiest part) counts least, and bans count from fewer games. A hero banned every
   game but never picked still ranks. */
export const proTrendRules: HeroTrendRules = {
  ...heroTrendRules,
  banRateWeight: 50,
  pickRateWeight: 30,
  winRateWeight: 20,
  minimumBanMatches: 10,
  countBans: true,
  unpickedTier: 'U',
  minimumPicks: 3,
};

/** The tier for a hero whose rank, as a share of the ranked heroes from best (0) to worst (1), is `position`. */
function tierAt(position: number): RankedHeroTier {
  let cutoff = 0;
  for (const tier of rankedHeroTiers) {
    cutoff += heroTierRules.tierShares[tier];
    if (position < cutoff) return tier;
  }
  return 'D';
}

export function rankHeroTiers(trends: readonly HeroTrend[], roster: readonly RankedHero[],
  rules: Pick<HeroTrendRules, 'countBans' | 'unpickedTier' | 'minimumPicks'> = heroTrendRules): HeroTierGroup[] {
  if (!trends.length) return [];

  const {minimumPicks} = rules;
  const appearances = ({games, bans}: HeroTrend) => games + (rules.countBans ? bans : 0);
  // With unpicked heroes unranked, a hero needs at least one pick to rank, however often it was banned.
  const rankable = (trend: HeroTrend) => appearances(trend) >= minimumPicks && (rules.unpickedTier === 'F' || trend.games > 0);
  const ranked = trends.filter(rankable).sort(compareHeroTrends);
  const groups: Record<RankedHeroTier, HeroTrend[]> = {S: [], A: [], B: [], C: [], D: []};

  // Tiers follow each hero's rank, so every tier is filled whenever enough heroes are ranked.
  // Heroes with the same score share the tier of their middle rank, so a flat field lands in B.
  for (let start = 0; start < ranked.length;) {
    let end = start;
    while (end + 1 < ranked.length && ranked[end + 1].score === ranked[start].score) end++;
    const tier = tierAt(((start + end) / 2 + 0.5) / ranked.length);
    groups[tier].push(...ranked.slice(start, end + 1));
    start = end + 1;
  }

  const unpicked = new Map(roster.map(hero => [hero.id, hero]));
  for (const {hero} of trends) unpicked.delete(hero.id);
  const unpickedHeroes = [...unpicked.values()].sort((a, b) => a.name.localeCompare(b.name))
    .map(hero => ({hero, games: 0, presence: 0, winRate: null, banRate: null}));

  const unranked = trends.filter(trend => !rankable(trend)).sort(compareHeroTrends);
  return [
    ...rankedHeroTiers.map(tier => ({tier, heroes: groups[tier]})),
    ...rules.unpickedTier === 'U'
      ? [{tier: 'U' as const, heroes: [...unranked, ...unpickedHeroes]}]
      : [{tier: 'F' as const, heroes: unpickedHeroes}, {tier: 'U' as const, heroes: unranked}],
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

/** Each value's distance from the average in standard deviations; all zeros when the values don't vary. */
function standardScores(values: readonly number[]) {
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const spread = Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);
  return values.map(value => spread > 1e-12 ? (value - average) / spread : 0);
}

/** Whether a sample has enough matches with known bans for ban rate to count toward the score. */
export function countBanMatches(matches: readonly Pick<HeroPick, 'matchId'>[], bans: RankedBans = {}) {
  return new Set(matches.map(match => match.matchId).filter(id => bans[id])).size;
}

/** roster names heroes that were only banned, when the rules count them. */
export function rankHeroes(matches: readonly HeroPick[], bans: RankedBans = {}, rules: HeroTrendRules = heroTrendRules,
  roster: readonly RankedHero[] = []): HeroTrend[] {
  const {recentMatchFraction, recentPickShare, winRateWeight, pickRateWeight, banRateWeight,
    winRatePriorGames, minimumBanMatches, countBans} = rules;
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

  // A hero can be in a match only once, so a hero's games are also the matches it was in.
  const totals = new Map<number, {hero: RankedHero; games: number; wins: number; recentGames: number}>();
  const matchIds = new Set<string>();

  for (const match of matches) {
    const sample = totals.get(match.hero.id) ?? {hero: match.hero, games: 0, wins: 0, recentGames: 0};
    sample.games++;
    sample.wins += Number(match.won);
    if (recentMatchIds.has(match.matchId)) sample.recentGames++;
    matchIds.add(match.matchId);
    totals.set(match.hero.id, sample);
  }

  // Ban rate: of the sample's matches whose bans are known, the share that banned each hero.
  const banMatchIds = [...matchIds].filter(id => bans[id]);
  const banCounts = new Map<number, number>();
  for (const id of banMatchIds) for (const heroId of new Set(bans[id])) banCounts.set(heroId, (banCounts.get(heroId) ?? 0) + 1);
  const useBans = banMatchIds.length >= minimumBanMatches;
  if (countBans && useBans) {
    const named = new Map(roster.map(hero => [hero.id, hero]));
    for (const heroId of banCounts.keys()) {
      const hero = named.get(heroId);
      if (hero && !totals.has(heroId)) totals.set(heroId, {hero, games: 0, wins: 0, recentGames: 0});
    }
  }

  if (totals.size === 0) return [];
  const samples = [...totals.values()];
  const averageWinRate = samples.reduce((sum, sample) => sum + sample.wins, 0) / matches.length;

  const rows = samples.map(({hero, games, wins, recentGames}) => {
    // Pick rate: the share of the sample's matches the hero was in (in 100 of 200 matches is 50%).
    const presence = games / matchIds.size;
    const recentPresence = recentMatchIds.size ? recentGames / recentMatchIds.size : 0;
    return {
      hero, games, wins, presence, recentPresence,
      winRate: games ? wins / games : 0,
      bans: useBans ? banCounts.get(hero.id) ?? 0 : 0,
      scoredWinRate: (wins + winRatePriorGames * averageWinRate) / (games + winRatePriorGames),
      banRate: useBans ? (banCounts.get(hero.id) ?? 0) / banMatchIds.length : null,
      pickRate: recentPickShare * recentPresence + (1 - recentPickShare) * presence,
    };
  });

  const winScores = standardScores(rows.map(row => row.scoredWinRate));
  const pickScores = standardScores(rows.map(row => row.pickRate));
  const banScores = standardScores(rows.map(row => row.banRate ?? 0));
  const pickWeight = useBans ? pickRateWeight : pickRateWeight + banRateWeight;
  const banWeight = useBans ? banRateWeight : 0;
  const totalWeight = winRateWeight + pickWeight + banWeight;

  return rows.map(({hero, games, wins, presence, recentPresence, winRate, scoredWinRate, banRate, bans}, index) => ({
    hero, games, wins, presence, recentPresence, winRate, scoredWinRate, banRate, bans,
    score: 50 + 10 * (winRateWeight * winScores[index] + pickWeight * pickScores[index] + banWeight * banScores[index]) / totalWeight,
  })).sort(compareHeroTrends);
}
