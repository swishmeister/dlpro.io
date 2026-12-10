import {env} from 'cloudflare:workers';
import {currentTeamName, teamDirectory} from './team-brand';
import {eventHref, listEvents, seriesLive, type EventSeries, type ProEvent} from './events';
import {streamFor} from './live-streams';

/* Live series: which series are being played now, and the in-game match each is on. The match ID comes
   from the stream watcher (scripts/stream-match-id.mjs --publish), which reads it off the broadcast and
   posts it to /api/live; it is kept in the LIVE_MATCHES KV namespace for a few hours. */

export type LiveGame = {
  matchId: number;
  /** Valve's broadcast relay for the match, from the Deadlock API; the page streams stats from it. */
  broadcastUrl: string | null;
  /** When the watcher last saw this match on stream, in seconds. */
  seenAt: number;
};
export type LiveTeam = {name: string; accounts: number[]; tags: string[]; players: {name: string; accountId: number | null}[]};

const gameLifetime = 6 * 60 * 60;
const key = (seriesId: string) => `series:${seriesId}`;

/** Every series being played now in a tournament tracked live (Night Shift), with its event and stream. */
export function liveSeries(now: number) {
  // Every event, not just those under way by date: a late series can run past its event's last day (UTC).
  return listEvents().flatMap(event => {
    const stream = streamFor(event);
    return stream ? event.series.filter(series => seriesLive(series, now)).map(series => ({event, series, stream})) : [];
  });
}

/** The newest Night Shift series with both teams known, for the live page's preview. */
export function previewSeries(): {event: ProEvent; series: EventSeries} | null {
  const found = listEvents().filter(event => streamFor(event))
    .flatMap(event => event.series.map(series => ({event, series})))
    .filter(({series}) => series.teams.every(team => team && !/^tb[ad]$/i.test(team)))
    .sort((a, b) => (b.series.startsAt ?? 0) - (a.series.startsAt ?? 0));
  return found[0] ?? null;
}

export function findSeries(id: string): {event: ProEvent; series: EventSeries} | null {
  for (const event of listEvents()) {
    const series = event.series.find(entry => entry.id === id);
    if (series) return {event, series};
  }
  return null;
}

/** A team's roster account IDs and the names its players' tags may use, to tell which side it plays. */
export function liveTeam(name: string): LiveTeam {
  const current = currentTeamName(name) ?? name;
  const entry = teamDirectory.find(team => team.name === current || team.aliases?.includes(name));
  return {
    name: current,
    accounts: entry?.roster?.flatMap(player => player.accountId ? [player.accountId] : []) ?? [],
    tags: [current, name, ...(entry?.aliases ?? [])],
    players: entry?.roster?.map(player => ({name: player.name, accountId: player.accountId ?? null})) ?? [],
  };
}

export const eventLink = (event: ProEvent) => eventHref(event.title);

const store = () => env.LIVE_MATCHES ?? null;
export const canStoreLiveGames = () => store() !== null;

export async function readLiveGame(seriesId: string): Promise<LiveGame | null> {
  return (await store()?.get<LiveGame>(key(seriesId), 'json')) ?? null;
}

/** Whether the stream watcher is finished with a series: it was decided, or no game turned up. Liquipedia's
    results lag, so a finished series can still be listed as live for a while; the watcher skips it. */
export async function seriesWatched(seriesId: string) {
  const kv = store();
  return kv ? await kv.get(`done:${seriesId}`) !== null : false;
}

export async function markSeriesWatched(seriesId: string, reason: string) {
  const kv = store();
  if (!kv) throw new Error('The LIVE_MATCHES KV namespace is not bound.');
  await kv.put(`done:${seriesId}`, reason, {expirationTtl: 24 * 60 * 60});
}

export async function saveLiveGame(seriesId: string, game: LiveGame) {
  const kv = store();
  if (!kv) throw new Error('The LIVE_MATCHES KV namespace is not bound.');
  await kv.put(key(seriesId), JSON.stringify(game), {expirationTtl: gameLifetime});
}

/** The publish token the watcher sends (the LIVE_PUBLISH_TOKEN secret). */
export const publishToken = () => env.LIVE_PUBLISH_TOKEN ?? null;
