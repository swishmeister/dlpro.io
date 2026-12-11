import {ChevronRight, Trophy} from 'lucide-react';
import {eventHref, eventWinner, type EventStatus, type ProEvent} from '@/lib/events';
import {tournamentLogo} from '@/lib/tournament';
import {EventTierBadge, RegionBadge} from './ArchiveBadges';
import UpcomingTournamentList, {type TournamentRow} from './UpcomingTournamentList';

const day = 24 * 60 * 60 * 1000;
const parts = (date: string) => {
  const value = new Date(`${date}T12:00:00Z`);
  return {month: value.toLocaleString('en-US', {month: 'short', timeZone: 'UTC'}), day: value.getUTCDate()};
};
/** "Dec 9", "Dec 8 – 13", "Dec 22 – Jan 3". */
export function dateRange(start: string, end: string) {
  const from = parts(start), to = parts(end);
  if (start === end) return `${from.month} ${from.day}`;
  return from.month === to.month ? `${from.month} ${from.day} – ${to.day}` : `${from.month} ${from.day} – ${to.month} ${to.day}`;
}
/** Days until a tournament starts, counted in whole UTC days. */
export function startsIn(start: string, now: number) {
  const today = new Date(now * 1000).toISOString().slice(0, 10);
  const days = Math.round((Date.parse(`${start}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / day);
  return days <= 0 ? 'Starts today' : days === 1 ? 'Starts tomorrow' : `Starts in ${days} days`;
}

export function EventMark({name, size}: {name: string; size: number}) {
  const logo = tournamentLogo(name);
  return <span className="event-mark" aria-hidden="true" style={{width: size, height: size}}>
    {logo ? <img src={logo} alt="" width={size - 8} height={size - 8} loading="lazy"/> : <Trophy size={Math.round(size * .45)}/>}
  </span>;
}

function EventRow({event, status, now}: {event: ProEvent; status: EventStatus; now: number}) {
  const pending = event.series.filter(series => !series.complete).length;
  return <a className="upcoming-tournament" data-status={status} href={eventHref(event.title)} target="_self">
    <span className="upcoming-tournament-date">
      <strong>{dateRange(event.start, event.end)}</strong>
      <small>{status === 'ongoing' ? <span className="upcoming-live">In progress</span> : status === 'completed' ? 'Ended' : startsIn(event.start, now)}</small>
    </span>
    <EventMark name={event.name} size={38}/>
    <span className="upcoming-tournament-name">
      <strong>{event.name}</strong>
      <span className="upcoming-tournament-tags">
        <EventTierBadge tier={event.tier}/>
        {event.weekly && <span className="upcoming-tournament-kind">Weekly</span>}
        {event.regions.map(region => <RegionBadge key={region} region={region}/>)}
      </span>
    </span>
    <span className="upcoming-tournament-fact"><small>Prize pool</small>{event.prize ?? '–'}</span>
    <span className="upcoming-tournament-fact"><small>Teams</small>{event.participants ?? '–'}</span>
    {status === 'completed'
      ? <span className="upcoming-tournament-fact"><small>Winner</small>{eventWinner(event) ?? '–'}</span>
      : <span className="upcoming-tournament-fact"><small>Series</small>{pending || '–'}</span>}
    <ChevronRight className="upcoming-tournament-go" size={18} aria-hidden="true"/>
  </a>;
}

/* The Upcoming tab's list: tournaments in progress, then the ones coming up (soonest first), then the
   finished ones, newest first, a few at a time. Each row opens the event's page. */
export default function UpcomingTournaments({events, past, pastStep, now}: {
  events: {event: ProEvent; status: EventStatus}[]; past: ProEvent[];
  /** How many finished tournaments show at first, and how many more each press of the arrow adds. */
  pastStep: number;
  now: number;
}) {
  const tagged = (event: ProEvent, section: TournamentRow['section'], status: EventStatus): TournamentRow => ({
    key: event.slug, section, regions: event.regions.length ? event.regions : ['International'], tier: event.tier ?? '',
    row: <EventRow event={event} status={status} now={now}/>,
  });
  const rows = [
    ...events.filter(entry => entry.status === 'ongoing').map(({event, status}) => tagged(event, 'ongoing', status)),
    ...events.filter(entry => entry.status === 'upcoming').map(({event, status}) => tagged(event, 'upcoming', status)),
    ...past.map(event => tagged(event, 'past', 'completed')),
  ];
  return <UpcomingTournamentList rows={rows} pastStep={pastStep}
    emptyUpcoming={<p className="upcoming-tournaments-empty">No upcoming NA or EU tournaments are listed on Liquipedia.</p>}/>;
}
