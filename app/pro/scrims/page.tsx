import type {Metadata} from 'next';
import ScrimArchive from '@/components/nightshift/ScrimArchive';
import {getScrimPatchArchive} from '@/lib/scrim-standings';
import {teamRegion} from '@/lib/team-region';
import {scrimSnapshot as snapshot} from '@/lib/scrims';

export const metadata: Metadata = {title: 'Scrims · DLPRO'};

export default function ScrimsPage() {
  const {patches, rankedMatchCount, context} = getScrimPatchArchive();
  const teamRegions = Object.fromEntries(snapshot.teams.map(({name}) => [name, teamRegion(name)]));
  return <ScrimArchive teams={snapshot.teams} patches={patches} rankedMatchCount={rankedMatchCount} teamRegions={teamRegions} context={context}/>;
}
