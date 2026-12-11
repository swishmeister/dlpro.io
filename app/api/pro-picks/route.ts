import {draftGames, draftHeroes} from '@/lib/draft-stats';
import {proGames, proPatches, proPicks} from '@/lib/pro-picks';

/* The hero pages' Pro tab data. bans and roster let its tier panel follow the Pro meta tier list
   (lib/pro-meta-data.ts): each official game's draft bans, when both sides' are known, and the drafted heroes. */
const drafts = draftGames();
const bans = Object.fromEntries(drafts.flatMap(game => game.sides.every(side => side.bans !== null)
  ? [[game.id, game.sides.flatMap(side => side.bans ?? [])]] : []));
const roster = draftHeroes(drafts).map(({id, name, image}) => ({id, name, image}));

export function GET() {
  return Response.json({patches: proPatches, picks: proPicks, games: proGames, bans, roster},
    {headers: {'Cache-Control': 'private, max-age=300'}});
}
