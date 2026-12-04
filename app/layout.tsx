import type {Metadata} from 'next';
import SiteHeader from '@/components/nightshift/SiteHeader';
import {TooltipProvider} from '@/components/ui/tooltip';
import './globals.css';
import './tracked-builds.css';
import './match-cards.css';
import './player-profiles.css';
import './scrims.css';
import './team-rankings.css';
import './series.css';
import './pro-hub.css';
import './text-rules.css';
export const metadata:Metadata={title:'DLPRO · Deadlock match stats',description:'Night Shift results, ranked builds, and match history for tracked Deadlock players.'};
export default function Layout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>
    <SiteHeader/>
    <TooltipProvider delayDuration={120} skipDelayDuration={200}>{children}</TooltipProvider>
  </body></html>;
}
