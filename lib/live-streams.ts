/* Where each tournament streams, for the live match page's player and the stream watcher, which reads
   match IDs off the broadcast (scripts/stream-match-id.mjs). Add a tournament here to give its live
   series a stream. */

/** The live match page for a series. */
export const liveHref = (series: {id: string}) => `/pro/live?series=${encodeURIComponent(series.id)}`;

export type LiveStream = {
  /** Shown on the "Watch on …" link. */
  platform: 'YouTube' | 'Twitch';
  /** The channel's page: opens the stream in a new tab. */
  watchUrl: string;
  /** For the page's embedded player. */
  embedUrl: string;
  /** What the watcher opens with yt-dlp to read the match ID off the spectator HUD. */
  captureUrl: string;
};

const youtube = (handle: string, channelId: string): LiveStream => ({
  platform: 'YouTube',
  watchUrl: `https://www.youtube.com/@${handle}/live`,
  embedUrl: `https://www.youtube.com/embed/live_stream?channel=${channelId}&autoplay=1&mute=1`,
  captureUrl: `https://www.youtube.com/@${handle}/live`,
});

const streams: {event: RegExp; stream: LiveStream}[] = [
  {event: /night shift/i, stream: youtube('DeadlockNightShift', 'UCDvq2YASy599TBWSxH2MMsA')},
];

/** The stream for an event, by its name or Liquipedia title, when one is known. */
export const streamFor = (event: {name: string; title: string}) =>
  streams.find(entry => entry.event.test(event.name) || entry.event.test(event.title))?.stream ?? null;
