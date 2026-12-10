import type {Metadata} from 'next';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import UpcomingTournaments from '@/components/nightshift/UpcomingTournaments';
import {currentTime} from '@/lib/clock';
import {eventsAhead, eventsPast} from '@/lib/events';

export const metadata: Metadata = {title: 'Upcoming matches · Pro Hub · DLPRO'};
// What counts as upcoming depends on the time of the request.
export const dynamic = 'force-dynamic';

/** Finished tournaments show this many at first, and this many more with each press of the arrow. */
const pastStep = 6;

export default function UpcomingPage() {
  const now = currentTime();
  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current="upcoming"/>
    <h1 className="sr-only">Pro Hub: upcoming matches</h1>
    <div className="upcoming-hub">
      <UpcomingTournaments events={eventsAhead(now)} past={eventsPast(now)} pastStep={pastStep} now={now}/>
    </div>
  </main></div>;
}
