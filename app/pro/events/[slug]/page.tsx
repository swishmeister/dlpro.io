import {ArrowLeft, ExternalLink} from 'lucide-react';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {EventTierBadge, RegionBadge} from '@/components/nightshift/ArchiveBadges';
import EventBracket from '@/components/nightshift/EventBracket';
import EventSeriesList from '@/components/nightshift/EventSeriesList';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import {TeamLogo} from '@/components/nightshift/TeamIdentity';
import {dateRange, EventMark, startsIn} from '@/components/nightshift/UpcomingTournaments';
import {currentTime} from '@/lib/clock';
import {eventSlug} from '@/lib/event-links';
import {eventStatus, eventStructure, eventTitle, eventWinner, findEvent, listedSeries, seriesLive} from '@/lib/events';
import {liveListing} from '@/lib/live-listing';
import {streamFor} from '@/lib/live-streams';
import {official} from '@/lib/pro-archive';
import {teamSlug} from '@/lib/team-brand';

type PageProps = {params: Promise<{slug: string}>; searchParams?: Promise<Record<string, string | string[] | undefined>>};

export async function generateMetadata({params}: PageProps): Promise<Metadata> {
  const event = findEvent((await params).slug);
  return {title: event ? `${event.name} · Pro Hub · DLPRO` : 'Event unavailable · DLPRO'};
}
// The event's status and its live series depend on the time of the request.
export const dynamic = 'force-dynamic';

const statusLabels = {upcoming: 'Upcoming', ongoing: 'In progress', completed: 'Completed'} as const;
const year = (date: string) => date.slice(0, 4);

/** A Night Shift edition's NA and EU pages, for the region switch (an edition runs in both regions). */
function nightShiftRegions(title: string) {
  const edition = /^(.*\/)(NA|EU)$/i.exec(title);
  if (!edition) return [];
  return ['NA', 'EU'].flatMap(region => {
    const sibling = findEvent(eventSlug(edition[1] + region));
    return sibling ? [{region, href: `/pro/events/${sibling.slug}`, current: region === edition[2].toUpperCase()}] : [];
  });
}

/* An event page: what the tournament is (tier, dates, prize pool, regions), who is in it, and its series
   stage by stage, from results to what is still to be played. */
export default async function EventPage({params, searchParams}: PageProps) {
  const event = findEvent((await params).slug);
  // ?series=<id> opens that series' overview (the home page's results link here).
  const opened = (await searchParams)?.series;
  if (!event) notFound();
  const now = currentTime();
  const status = eventStatus(event, now);
  const winner = status === 'completed' ? eventWinner(event) : undefined;
  const series = listedSeries(event, now);
  const regionPages = event.weekly ? nightShiftRegions(event.title) : [];
  // Only Night Shift is tracked live: its series being played open the live series popup.
  const live = streamFor(event) ? await Promise.all(series.filter(entry => seriesLive(entry, now)).map(entry => liveListing(event, entry))) : [];
  // Drawn bracket and groups when the sync has the event's format; otherwise the list of its series.
  const stages = eventStructure(event.title);
  // Under a drawn bracket, the series list keeps to what has been played (the results), stage by stage.
  const played = series.filter(entry => entry.complete || entry.wins[0] + entry.wins[1] > 0);
  // The event's archived games (drafts, scoreboards), so its played matches open their stats.
  const seriesIds = new Set(series.map(entry => entry.id));
  const games = official.filter(game => (game.event.series && seriesIds.has(game.event.series.id))
    || eventTitle(game.event.series?.sourceUrl ?? '') === event.title);

  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current={status === 'completed' ? 'night-shift' : 'upcoming'}/>
    {status === 'completed'
      ? <a className="ranking-details-back" href="/pro" target="_self"><ArrowLeft size={15} aria-hidden="true"/>Match results</a>
      : <a className="ranking-details-back" href="/pro/upcoming" target="_self"><ArrowLeft size={15} aria-hidden="true"/>Upcoming tournaments</a>}
    <header className="event-head" data-status={status}>
      <EventMark name={event.name} size={60}/>
      <div className="event-head-title">
        <h1>{event.name}</h1>
        <div className="upcoming-tournament-tags">
          <EventTierBadge tier={event.tier}/>
          {event.weekly && <span className="upcoming-tournament-kind">Weekly</span>}
          {event.regions.map(region => <RegionBadge key={region} region={region}/>)}
          <span className="event-status" data-status={status}>{statusLabels[status]}</span>
        </div>
        {winner && <p className="event-winner">Won by
          <TeamLogo team={winner}/><a href={`/teams/${teamSlug(winner)}`} target="_self">{winner}</a></p>}
        {status === 'upcoming' && <p className="event-countdown">{startsIn(event.start, now)}</p>}
      </div>
      <dl className="ranking-details-stats">
        <div><dt>Dates</dt><dd>{dateRange(event.start, event.end)}<small>{year(event.end)}</small></dd></div>
        <div><dt>Prize pool</dt><dd>{event.prize ?? '–'}</dd></div>
        <div><dt>Teams</dt><dd>{event.participants ?? '–'}</dd></div>
      </dl>
      <a className="event-source" href={event.url} target="_blank" rel="noreferrer">Liquipedia<ExternalLink size={13} aria-hidden="true"/></a>
      {regionPages.length > 1 && <nav className="event-region-switch" aria-label="Night Shift region">
        {regionPages.map(page => <a key={page.region} href={page.href} target="_self" aria-current={page.current ? 'page' : undefined}>{page.region}</a>)}
      </nav>}
    </header>
    {stages.length > 0 ? <EventBracket stages={stages} now={now} results={played} games={games}
      live={live} initialSeries={typeof opened === 'string' ? opened : undefined}/>
      : <div className="event-body">
        <section aria-labelledby="event-matches">
          <h2 id="event-matches">Matches</h2>
          {series.length ? <EventSeriesList series={series} now={now} live={live}/>
            : <p className="empty-state upcoming-empty">No series listed yet. They appear once Liquipedia lists both teams in the bracket.</p>}
        </section>
      </div>}
  </main></div>;
}
