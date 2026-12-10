import {currentTime} from '@/lib/clock';
import {canStoreLiveGames, findSeries, liveSeries, liveTeam, markSeriesWatched, publishToken, readLiveGame, saveLiveGame, seriesWatched} from '@/lib/live-match';
import {deadlockApi} from '@/lib/live-stats.mjs';

/* Live series and the match each is on.
   GET /api/live                  series being played now (from their Liquipedia start time), with their streams,
                                  score, and whether the watcher is done with them (the watcher and the Worker's
                                  cron read this)
   GET /api/live?series=<id>      the match a series is on, if the watcher has seen one (the live popup polls this)
   POST /api/live                 {series, matchId, broadcastUrl?}: the watcher reports a match it read off the stream;
                                  or {series, done: true, reason}: the watcher is finished with the series.
                                  Both need "Authorization: Bearer <LIVE_PUBLISH_TOKEN>". */

export const dynamic = 'force-dynamic';
const noStore = {'Cache-Control': 'no-store'};

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('series');
  if (id) {
    if (!findSeries(id)) return Response.json({error: 'Unknown series.'}, {status: 404, headers: noStore});
    return Response.json({game: await readLiveGame(id).catch(() => null)}, {headers: noStore});
  }
  const now = currentTime();
  const live = await Promise.all(liveSeries(now).map(async ({event, series, stream}) => ({
    series: series.id, event: event.name, teams: series.teams, rosters: series.teams.map(liveTeam), captureUrl: stream.captureUrl,
    bestOf: series.bestOf, wins: series.wins, startsAt: series.startsAt, done: await seriesWatched(series.id).catch(() => false),
  })));
  return Response.json({live, storing: canStoreLiveGames()}, {headers: noStore});
}

/** Spectates the match once through the Deadlock API, so visitors' browsers stream from its broadcast
    without each spending a spectate (6 an hour per visitor without an API key). */
async function broadcastUrl(matchId: number) {
  const response = await fetch(`${deadlockApi}/v1/matches/${matchId}/live/url`, {signal: AbortSignal.timeout(20_000)});
  if (!response.ok) return null;
  const body = await response.json() as {broadcast_url?: string};
  return body.broadcast_url ?? null;
}

export async function POST(request: Request) {
  const token = publishToken();
  if (!token || request.headers.get('Authorization') !== `Bearer ${token}`) {
    return Response.json({error: 'Not allowed.'}, {status: 401, headers: noStore});
  }
  const body = await request.json().catch(() => null) as {series?: unknown; matchId?: unknown; broadcastUrl?: unknown; done?: unknown; reason?: unknown} | null;
  const id = typeof body?.series === 'string' ? body.series : '';
  const matchId = Number(body?.matchId);
  if (!findSeries(id)) return Response.json({error: 'Unknown series.'}, {status: 404, headers: noStore});
  if (body?.done === true) {
    await markSeriesWatched(id, typeof body.reason === 'string' ? body.reason.slice(0, 200) : 'done');
    return Response.json({done: true}, {headers: noStore});
  }
  if (!Number.isSafeInteger(matchId) || matchId <= 0) return Response.json({error: 'Bad match ID.'}, {status: 400, headers: noStore});
  // A broadcast URL the watcher already has saves a spectate; only Valve's relays are accepted.
  const given = typeof body?.broadcastUrl === 'string' && /^https?:\/\/[a-z0-9.-]+\.steamcontent\.com\/tv\/\d+_\d+$/.test(body.broadcastUrl)
    ? body.broadcastUrl : null;
  const previous = await readLiveGame(id);
  // The same match again only refreshes when it was last seen; its broadcast URL is kept.
  const game = previous?.matchId === matchId && previous.broadcastUrl
    ? {...previous, seenAt: currentTime()}
    : {matchId, broadcastUrl: given ?? await broadcastUrl(matchId), seenAt: currentTime()};
  await saveLiveGame(id, game);
  return Response.json({game}, {headers: noStore});
}
