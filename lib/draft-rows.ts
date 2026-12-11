/* Per-hero draft counts, shared by the Drafts page (components/nightshift/DraftStats.tsx) and the home page's
   Pro meta box. Kept free of data imports, since the Drafts page runs in the browser. */
import type {DraftGame, DraftHero} from './draft-stats';

export type DraftRow = {hero: DraftHero; picked: number; picks: number; wins: number; scored: number; banned: number; present: number};

/** The tournament tiers the Drafts page shows by default. */
export const defaultDraftTiers = ['A', 'B'];

/* Per hero, over the games shown: picks (a game counts once even if both teams took the hero), bans,
   presence (picked or banned in the game) and win rate when picked (each team's pick scored on its own). */
export function draftRows(games: DraftGame[], heroes: DraftHero[]): DraftRow[] {
  const rows = new Map<number, DraftRow>(heroes.map(hero => [hero.id, {hero, picked: 0, picks: 0, wins: 0, scored: 0, banned: 0, present: 0}]));
  for (const game of games) {
    const picked = new Set<number>(), banned = new Set<number>();
    for (const side of game.sides) {
      for (const id of side.picks) {
        picked.add(id);
        const row = rows.get(id);
        if (!row) continue;
        row.picks++;
        if (side.won !== null) { row.scored++; if (side.won) row.wins++; }
      }
      for (const id of side.bans ?? []) banned.add(id);
    }
    for (const id of picked) { const row = rows.get(id); if (row) row.picked++; }
    for (const id of banned) { const row = rows.get(id); if (row) row.banned++; }
    for (const id of new Set([...picked, ...banned])) { const row = rows.get(id); if (row) row.present++; }
  }
  return [...rows.values()];
}

/** The Drafts page's default order: presence (games picked or banned in), then name. */
export const byPresence = (a: DraftRow, b: DraftRow) => b.present - a.present || a.hero.name.localeCompare(b.hero.name);
