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
  weeklyPresence: number | null;
  winRate: number;
  score: number;
};

export function rankedInventoryAt(match: RankedMatch, time = match.build.duration) {
  return match.build.items.filter(item => item.time <= time && (!item.soldTime || item.soldTime > time));
}

export function rankHeroes(matches: RankedMatch[], snapshotEnd: string): HeroTrend[] {
  const end = Date.parse(snapshotEnd);
  const weekStart = end - 7 * 24 * 60 * 60 * 1000;
  const totals = new Map<number, {hero: RankedHero; games: number; wins: number; weeklyGames: number}>();
  let weeklyTotal = 0;

  for (const match of matches) {
    const sample = totals.get(match.hero.id) ?? {hero: match.hero, games: 0, wins: 0, weeklyGames: 0};
    sample.games++;
    sample.wins += Number(match.won);
    const playedAt = Date.parse(match.playedAt);
    if (playedAt >= weekStart && playedAt <= end) {
      sample.weeklyGames++;
      weeklyTotal++;
    }
    totals.set(match.hero.id, sample);
  }

  if (totals.size === 0) return [];
  const samples = [...totals.values()];
  const mostPlayed = Math.max(...samples.map(sample => sample.games));
  const mostPlayedThisWeek = Math.max(1, ...samples.map(sample => sample.weeklyGames));

  return samples.map(({hero, games, wins, weeklyGames}) => {
    const winRate = wins / games;
    const presence = games / matches.length;
    const weeklyPresence = weeklyTotal ? weeklyGames / weeklyTotal : null;
    const score = 60 * (games / mostPlayed) + 20 * winRate + 20 * (weeklyGames / mostPlayedThisWeek);
    return {hero, games, wins, presence, weeklyPresence, winRate, score};
  }).sort((a, b) =>
    b.score - a.score || b.games - a.games || b.winRate - a.winRate || a.hero.name.localeCompare(b.hero.name)
  );
}
