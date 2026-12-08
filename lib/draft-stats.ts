import {heroes as catalogHeroes} from './data/catalog.json';
import draftedHeroes from './data/draft-heroes.json';
import {heroMinimapIcon} from './hero-portraits';
import {official} from './pro-archive';
import {patchAt, proPatches} from './pro-picks';

/* Draft data for the Pro Hub's Draft Stats tab: every archived official game with its full draft (both
   teams' picks and bans, from Liquipedia). The page aggregates these per hero for the chosen patch and
   region, so the rows stay small: hero ids and who won. */

/** One team's draft. Bans are null when Liquipedia doesn't list them. */
export type DraftSide = {team: string; picks: number[]; bans: number[] | null; firstRoundBans?: number[] | null; won: boolean | null};
/** event: the tournament's name; tier: its tier (S to D), empty when it has none. series: the series id (the game's
    own id when it has no series) and seriesLabel its teams and stage, for the series filter. */
export type DraftGame = {id: string; label: string; event: string; tier: string; patch: string; region: string;
  series: string; seriesLabel: string; sides: [DraftSide, DraftSide]};
export type DraftHero = {id: number; name: string; icon: string; image: string};

const catalog: Readonly<Record<string, {name: string; image: string} | undefined>> = catalogHeroes;
const sameHeroes = (a: number[], b: number[]) => a.length === b.length && a.every(id => b.includes(id));

export function draftGames(): DraftGame[] {
  return official.flatMap(game => {
    const teams = game.event.draft?.teams;
    if (teams?.length !== 2 || teams.some(team => !team.picks?.length)) return [];
    // A draft side won when its picks are the heroes the winning team played (the draft's own team
    // names can be spelled differently from the replay's).
    const winners = game.winner === null ? null
      : game.players.filter(player => player.team === game.winner).flatMap(player => player.heroId ? [player.heroId] : []);
    const sides = teams.map(team => ({
      team: team.name, picks: team.picks ?? [], bans: team.bans ?? null, firstRoundBans: team.firstRoundBans ?? null,
      won: winners ? sameHeroes(team.picks ?? [], winners) : null,
    })) as [DraftSide, DraftSide];
    // If neither (or both) sides match the winning heroes, the result can't be credited to a draft.
    if (sides[0].won === sides[1].won) for (const side of sides) side.won = null;
    const label = `${game.event.name}${game.event.game ? ` · Game ${game.event.game}` : ''}`;
    const seriesTeams = game.event.series?.teams ?? sides.map(side => side.team);
    return [{id: game.id, label, event: game.event.name, tier: game.event.tier ?? '', patch: patchAt(new Date(game.startTime * 1000).toISOString()),
      region: game.event.region, series: game.event.series?.id ?? game.id, seriesLabel: `${seriesTeams.join(' vs ')} · ${game.event.stage}`, sides}];
  });
}

/** The hero roster for the table: every hero pros have drafted or played (as the Ranked tier list counts it),
    so heroes no one picks or bans in the games shown still get a row. */
export function draftHeroes(games: DraftGame[]): DraftHero[] {
  const ids = new Set([
    ...Object.keys(draftedHeroes).map(Number),
    ...official.flatMap(game => game.players.flatMap(player => player.heroId ? [player.heroId] : [])),
    ...games.flatMap(game => game.sides.flatMap(side => [...side.picks, ...side.bans ?? []])),
  ]);
  return [...ids].flatMap(id => {
    const hero = catalog[id];
    return hero ? [{id, name: hero.name, icon: heroMinimapIcon(id, hero.image), image: hero.image}] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Patches with drafted games, newest first. */
export function draftPatches(games: DraftGame[]) {
  const used = new Set(games.map(game => game.patch));
  return proPatches.filter(patch => used.has(patch.id));
}
