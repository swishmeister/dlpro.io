import {official} from '@/lib/pro-archive';
import {archiveSeriesKey} from '@/lib/pro-results';

/* One series' games in full (players, drafts) for Match Results' series overview, which lists the archive
   without them (see app/pro/page.tsx). ?key= is the series' key there (archiveSeriesKey). */
export function GET(request: Request) {
  const key = new URL(request.url).searchParams.get('key');
  const games = key ? official.filter(match => archiveSeriesKey(match) === key) : [];
  if (!games.length) return Response.json({error: 'No such series.'}, {status: 404});
  return Response.json({games}, {headers: {'Cache-Control': 'public, max-age=300'}});
}
