'use client';

import {useSyncExternalStore} from 'react';
import {seriesLive, type EventSeries} from '@/lib/events';
import {teamSlug} from '@/lib/team-brand';
import {TeamLogo} from './TeamIdentity';

/* Times are shown in the visitor's time zone; the server (and first render) uses UTC. */
const noChanges = () => () => {};
const useTimeZone = () => useSyncExternalStore(noChanges, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => 'UTC');

function When({series, zone, live}: {series: EventSeries; zone: string; live: boolean}) {
  if (live) return <span className="upcoming-live">Live</span>;
  const date = series.startsAt ? new Date(series.startsAt * 1000) : new Date(`${series.date}T12:00:00Z`);
  const timeZone = series.startsAt ? zone : 'UTC';
  return <time dateTime={series.startsAt ? date.toISOString() : series.date}>
    <strong>{date.toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone})}</strong>
    <small>{series.startsAt ? date.toLocaleString('en-US', {hour: 'numeric', minute: '2-digit', timeZone, timeZoneName: 'short'}) : 'Time TBA'}</small>
  </time>;
}

function Team({series, side}: {series: EventSeries; side: 0 | 1}) {
  const name = series.teams[side];
  const result = series.winner === null ? undefined : series.winner === side ? 'won' : 'lost';
  return <span className="event-match-team" data-side={side} data-result={result}>
    <TeamLogo team={name}/>
    <a href={`/teams/${teamSlug(name)}`} target="_self">{name}</a>
  </span>;
}

/* An event's series, one group per stage in the order they were played: results, then what is live or
   still to come. */
export default function EventSeriesList({series, now, note = true, stats}: {
  series: EventSeries[]; now: number; note?: boolean;
  /** Opens a series' stats, when its games are archived. */
  stats?: (series: EventSeries) => (() => void) | undefined;
}) {
  const zone = useTimeZone();
  const stages = new Map<string, EventSeries[]>();
  for (const entry of series) stages.set(entry.stage, [...stages.get(entry.stage) ?? [], entry]);
  return <div className="event-stages">
    {[...stages].map(([stage, list]) => <section key={stage} className="event-stage" aria-label={stage}>
      <h3>{stage}</h3>
      <ol className="event-match-list">
        {list.map(entry => {
          const live = seriesLive(entry, now);
          const played = entry.complete || live || entry.wins[0] + entry.wins[1] > 0;
          const open = stats?.(entry);
          return <li key={entry.id} className="event-match" data-state={entry.complete ? 'done' : live ? 'live' : 'scheduled'}
            data-draw={entry.complete && entry.winner === null || undefined} data-openable={open ? '' : undefined}
            onClick={open && (event => { if (!(event.target as Element).closest('a, button')) open(); })}>
            <span className="event-match-when"><When series={entry} zone={zone} live={live}/></span>
            <Team series={entry} side={0}/>
            {open ? <button type="button" className="event-match-score" onClick={open}
              aria-label={`Match stats: ${entry.teams[0]} ${entry.wins[0]}, ${entry.teams[1]} ${entry.wins[1]}`}>
              <b data-win={entry.winner === 0 || undefined}>{entry.wins[0]}</b>:<b data-win={entry.winner === 1 || undefined}>{entry.wins[1]}</b>
            </button> : <span className="event-match-score" aria-label={played ? `Score ${entry.wins[0]} to ${entry.wins[1]}` : 'versus'}>
              {played ? <><b data-win={entry.winner === 0 || undefined}>{entry.wins[0]}</b>:<b data-win={entry.winner === 1 || undefined}>{entry.wins[1]}</b></> : 'vs'}
            </span>}
            <Team series={entry} side={1}/>
            <span className="event-match-format">Bo{entry.bestOf}</span>
          </li>;
        })}
      </ol>
    </section>)}
    {note && <p className="archive-note">Times are in {zone === 'UTC' ? 'UTC' : 'your local time'}. Series come from the event&apos;s Liquipedia bracket and refresh twice a day.</p>}
  </div>;
}
