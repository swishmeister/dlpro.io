import {liquipediaTournamentTitle} from './pro-collection.mjs';

/* Where an event's page lives, worked out from a Liquipedia link alone, so client pages (Match Results,
   team profiles) can link to it without loading the event data. */

/** The tournament a Liquipedia page belongs to ("1win tourney deadlock/05" for its /Group_Stage page). */
export function eventTitle(url: string) {
  return liquipediaTournamentTitle(url)?.replace(/\/(?:open |closed )?qualifiers?$/i, '');
}
export const eventSlug = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const eventHref = (title: string) => `/pro/events/${eventSlug(title)}`;

/** One link per event among these games (a Night Shift day has an NA and an EU edition), labelled by region. */
export function eventLinks(events: {sourceUrl?: string; region?: string}[]) {
  const links = new Map<string, {href: string; region?: string}>();
  for (const event of events) {
    const title = event.sourceUrl && eventTitle(event.sourceUrl);
    if (title && !links.has(title)) links.set(title, {href: eventHref(title), region: event.region});
  }
  return [...links.values()];
}
