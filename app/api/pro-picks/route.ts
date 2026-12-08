import {proGames, proPatches, proPicks} from '@/lib/pro-picks';

export function GET() {
  return Response.json({patches: proPatches, picks: proPicks, games: proGames}, {headers: {'Cache-Control': 'private, max-age=300'}});
}
