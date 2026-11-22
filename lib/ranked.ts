export type RankedItem = {
  id: number;
  index: number;
  name: string;
  time: number;
  slot: string;
  image: string;
  soldTime: number | null;
  flags: number;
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

export type HeroTrend = {hero: RankedHero; games: number; wins: number; presence: number; winRate: number; score: number};

export function rankedInventoryAt(match: RankedMatch, time = match.build.duration) {
  return match.build.items.filter(item => item.time <= time && (!item.soldTime || item.soldTime > time));
}

export function rankHeroes(matches: RankedMatch[]): HeroTrend[] {
  const totals = new Map<number, {hero: RankedHero; games: number; wins: number}>();
  for (const match of matches) {
    const sample = totals.get(match.hero.id) ?? {hero: match.hero, games: 0, wins: 0};
    sample.games++;
    sample.wins += Number(match.won);
    totals.set(match.hero.id, sample);
  }

  if (totals.size === 0) return [];
  const mostPlayed = Math.max(...Array.from(totals.values(), hero => hero.games));
  return Array.from(totals.values(), sample => {
    const winRate = sample.wins / sample.games;
    const presence = sample.games / matches.length;
    return {...sample, presence, winRate, score: 80 * (sample.games / mostPlayed) + 20 * winRate};
  }).sort((a, b) =>
    b.score - a.score || b.games - a.games || b.winRate - a.winRate || a.hero.name.localeCompare(b.hero.name)
  );
}
