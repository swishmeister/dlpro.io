import HomeBoxes from '@/components/nightshift/HomeBoxes';
import {currentTime} from '@/lib/clock';
import {homeData} from '@/lib/home-boxes';
import {liveListingFor} from '@/lib/live-listing';
import './home.css';

// The featured match, results and rankings depend on the time of the request.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const now = currentTime();
  const data = homeData(now);
  // A Night Shift series being played opens its live series overview.
  const listings = await Promise.all(data.upcomingMatches.filter(entry => entry.live && entry.liveStats)
    .map(entry => liveListingFor(entry.series.id)));
  const live = Object.fromEntries(listings.flatMap(listing => listing ? [[listing.series.id, listing]] : []));
  return <HomeBoxes data={data} now={now} live={live}/>;
}
