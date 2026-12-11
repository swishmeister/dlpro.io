'use client';
import {useSyncExternalStore} from 'react';

/* Times are shown in the visitor's time zone; the server (and first render) uses UTC, as on the Upcoming page. */
const noChanges = () => () => {};
const useTimeZone = () => useSyncExternalStore(noChanges, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => 'UTC');

/** A series' start, e.g. "Dec 11 · 11:00 AM EST"; just the date when its time isn't known yet. */
export default function MatchTime({startsAt, date}: {startsAt: number | null; date: string}) {
  const zone = useTimeZone();
  if (!startsAt) {
    const day = new Date(`${date}T12:00:00Z`);
    return <time dateTime={date}>{day.toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'})} · Time TBA</time>;
  }
  const start = new Date(startsAt * 1000);
  return <time dateTime={start.toISOString()}>
    {start.toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone: zone})} · {start.toLocaleString('en-US',
      {hour: 'numeric', minute: '2-digit', timeZone: zone, timeZoneName: 'short'})}
  </time>;
}
