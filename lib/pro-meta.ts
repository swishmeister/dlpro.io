import {countBanMatches, proTrendRules, rankHeroes, type HeroPick, type HeroTrend, type RankedBans, type RankedHero} from './ranked';

/* The Pro Hub's Meta Analysis tab: for the chosen patch, region and tournament tier, the official pro games'
   hero tier list (scored with proTrendRules, bans from the Liquipedia drafts) and a table of every per-hero
   stat the archive holds. Kept free of data imports, so the page can filter and recount in the browser;
   lib/pro-meta-data.ts builds the games on the server. Scrims are left out: their drafts and stakes differ. */

export type MetaPlayer = {
  hero: number; won: boolean | null; mvp: boolean;
  kills: number | null; deaths: number | null; assists: number | null;
  souls: number | null; damage: number | null; objective: number | null; healing: number | null;
};
/** One official game. tier is '' for events without one; bans is null when the draft doesn't list them. */
export type MetaGame = {
  id: string; patch: string; playedAt: string; region: string; tier: string; event: string;
  /** Length in seconds. */
  duration: number;
  bans: number[] | null;
  /** Heroes drafted by either team. */
  picks: number[];
  players: MetaPlayer[];
};

export type MetaHeroRow = {
  hero: RankedHero;
  games: number; wins: number;
  winRate: number | null;
  /** Share of the games the hero was played in. */
  pickRate: number;
  /** Share of games with known bans that banned the hero; null when too few games have bans. */
  banRate: number | null;
  /** Share of games with known bans in which the hero was picked or banned. */
  contestRate: number | null;
  kills: number | null; deaths: number | null; assists: number | null;
  /** (kills + assists) / deaths over all the hero's games. */
  kda: number | null;
  soulsPerMinute: number | null;
  damagePerMinute: number | null;
  objectivePerMinute: number | null;
  healingPerMinute: number | null;
  mvpRate: number | null;
  /** Average game length, in seconds. */
  duration: number | null;
};

/** When the tab warns that its sample is thin. */
export const limitedInfoRules = {
  /** A hero with fewer games than this is thinly sampled... */
  heroGames: 5,
  /** ...and the warning shows when more than this share of the hero pool is. */
  thinHeroShare: 0.6,
  /** A tournament lacks draft data when fewer than half its games have full drafts (picks and bans); the warning
      shows when more than this share of the tournaments shown lack it. */
  missingDraftShare: 0.5,
};

export type MetaSummary = {
  games: number; banGames: number; trends: HeroTrend[]; rows: MetaHeroRow[];
  /** Heroes in the pool, and how many have fewer than limitedInfoRules.heroGames games. */
  heroPool: number; thinHeroes: number;
  /** Tournaments in the games, and how many lack draft data. */
  events: number; eventsWithoutDrafts: number;
};

type Totals = {
  games: number; wins: number; decided: number; mvps: number;
  kills: number[]; deaths: number[]; assists: number[];
  souls: [number, number]; damage: [number, number]; objective: [number, number]; healing: [number, number];
  duration: number;
};
const add = (pair: [number, number], value: number | null, minutes: number) => {
  if (value === null || !Number.isFinite(value) || minutes <= 0) return;
  pair[0] += value; pair[1] += minutes;
};
const perMinute = ([total, minutes]: [number, number]) => minutes > 0 ? total / minutes : null;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => values.length ? sum(values) / values.length : null;

/** The tier list's trends and the table's rows over a set of games. */
export function metaSummary(games: readonly MetaGame[], roster: readonly RankedHero[]): MetaSummary {
  const heroes = new Map(roster.map(hero => [hero.id, hero]));
  const bans: RankedBans = {};
  const banCounts = new Map<number, number>(), contested = new Map<number, number>();
  const bump = (counts: Map<number, number>, hero: number) => counts.set(hero, (counts.get(hero) ?? 0) + 1);
  for (const game of games) {
    if (!game.bans) continue;
    bans[game.id] = game.bans;
    for (const hero of new Set(game.bans)) bump(banCounts, hero);
    for (const hero of new Set([...game.bans, ...game.picks])) bump(contested, hero);
  }

  const picks: HeroPick[] = [];
  const totals = new Map<number, Totals>();
  for (const game of games) for (const player of game.players) {
    const hero = heroes.get(player.hero);
    if (!hero) continue;
    if (player.won !== null) picks.push({matchId: game.id, patch: game.patch, playedAt: game.playedAt, hero, won: player.won});
    const row = totals.get(player.hero) ?? {games: 0, wins: 0, decided: 0, mvps: 0, kills: [], deaths: [], assists: [],
      souls: [0, 0], damage: [0, 0], objective: [0, 0], healing: [0, 0], duration: 0};
    const minutes = game.duration / 60;
    row.games++;
    if (player.won !== null) { row.decided++; if (player.won) row.wins++; }
    if (player.mvp) row.mvps++;
    if (player.kills !== null) row.kills.push(player.kills);
    if (player.deaths !== null) row.deaths.push(player.deaths);
    if (player.assists !== null) row.assists.push(player.assists);
    add(row.souls, player.souls, minutes);
    add(row.damage, player.damage, minutes);
    add(row.objective, player.objective, minutes);
    add(row.healing, player.healing, minutes);
    row.duration += game.duration;
    totals.set(player.hero, row);
  }

  const banGames = countBanMatches(games.map(game => ({matchId: game.id})), bans);
  const usesBans = banGames >= proTrendRules.minimumBanMatches;
  const rows: MetaHeroRow[] = roster.map(hero => {
    const row = totals.get(hero.id);
    const banRate = usesBans ? (banCounts.get(hero.id) ?? 0) / banGames : null;
    const contestRate = usesBans ? (contested.get(hero.id) ?? 0) / banGames : null;
    if (!row) return {hero, games: 0, wins: 0, winRate: null, pickRate: 0, banRate, contestRate, kills: null, deaths: null,
      assists: null, kda: null, soulsPerMinute: null, damagePerMinute: null, objectivePerMinute: null, healingPerMinute: null,
      mvpRate: null, duration: null};
    const kills = average(row.kills), deaths = average(row.deaths), assists = average(row.assists);
    return {
      hero, games: row.games, wins: row.wins,
      winRate: row.decided ? row.wins / row.decided : null,
      pickRate: games.length ? row.games / games.length : 0, banRate, contestRate,
      kills, deaths, assists,
      kda: kills === null || assists === null ? null : (sum(row.kills) + sum(row.assists)) / Math.max(1, sum(row.deaths)),
      soulsPerMinute: perMinute(row.souls), damagePerMinute: perMinute(row.damage),
      objectivePerMinute: perMinute(row.objective), healingPerMinute: perMinute(row.healing),
      mvpRate: row.mvps / row.games, duration: row.duration / row.games,
    };
  });

  const eventGames = new Map<string, {games: number; drafted: number}>();
  for (const game of games) {
    const entry = eventGames.get(game.event) ?? {games: 0, drafted: 0};
    entry.games++;
    if (game.bans) entry.drafted++;
    eventGames.set(game.event, entry);
  }

  return {
    games: games.length, banGames, trends: rankHeroes(picks, usesBans ? bans : {}, proTrendRules, roster), rows,
    heroPool: roster.length, thinHeroes: rows.filter(row => row.games < limitedInfoRules.heroGames).length,
    events: eventGames.size, eventsWithoutDrafts: [...eventGames.values()].filter(entry => entry.drafted < entry.games / 2).length,
  };
}
