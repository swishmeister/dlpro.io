import {proPatches, proPicks} from '@/lib/pro-picks';

export function GET() {
  return Response.json({patches: proPatches, picks: proPicks}, {headers: {'Cache-Control': 'private, max-age=300'}});
}
