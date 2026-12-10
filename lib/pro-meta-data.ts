import {competitiveHistory} from './competitive-history';
import {draftGames, draftHeroes} from './draft-stats';
import {patchAt, proGames, proPatches} from './pro-picks';
import type {MetaGame} from './pro-meta';
import type {RankedHero} from './ranked';

/** Every official pro game for the Meta Analysis tab, with the patches that have any (newest first) and the hero roster. */
export function proMetaGames(): {games: MetaGame[]; patches: {id: string; name: string}[]; roster: RankedHero[]} {
  const drafts = draftGames();
  const draftById = new Map(drafts.map(game => [game.id, game]));
  const games = new Map<string, MetaGame>();
  for (const entry of competitiveHistory) {
    if (entry.kind !== 'pro') continue;
    let game = games.get(entry.matchId);
    if (!game) {
      const draft = draftById.get(entry.matchId);
      const info = proGames[entry.matchId];
      game = {
        id: entry.matchId, patch: patchAt(entry.playedAt), playedAt: entry.playedAt,
        region: info?.region ?? '', tier: info?.tier ?? '', event: info?.event ?? entry.event.name, duration: entry.duration,
        bans: draft && draft.sides.every(side => side.bans !== null) ? draft.sides.flatMap(side => side.bans ?? []) : null,
        picks: draft ? draft.sides.flatMap(side => side.picks) : [],
        players: [],
      };
      games.set(entry.matchId, game);
    }
    const [kills, deaths, assists] = entry.kda;
    game.players.push({hero: entry.hero.id, won: entry.won, mvp: Boolean(entry.mvp), kills, deaths, assists,
      souls: entry.netWorth, damage: entry.heroDamage, objective: entry.objectiveDamage, healing: entry.build?.healing ?? null});
  }
  // Without a draft, the heroes played stand in for the picks.
  for (const game of games.values()) if (!game.picks.length) game.picks = [...new Set(game.players.map(player => player.hero))];

  const list = [...games.values()].filter(game => game.patch !== 'unknown');
  const used = new Set(list.map(game => game.patch));
  return {
    games: list,
    patches: proPatches.filter(patch => used.has(patch.id)),
    roster: draftHeroes(drafts).map(({id, name, image}) => ({id, name, image})),
  };
}
