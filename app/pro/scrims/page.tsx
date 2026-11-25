import type {Metadata} from 'next';
import ScrimArchive from '@/components/nightshift/ScrimArchive';
import {getScrimStandings} from '@/lib/night-shift-standings';
import {teamRegion} from '@/lib/team-region';
import {scrimSnapshot as snapshot} from '@/lib/scrims';

export const metadata: Metadata = {title: 'Scrims · DLPRO'};

export default function ScrimsPage() {
  const teamRegions = Object.fromEntries(snapshot.teams.map(({name}) => [name, teamRegion(name)]));
  return <ScrimArchive teams={snapshot.teams} matches={snapshot.matches} standings={getScrimStandings()} teamRegions={teamRegions}/>;
}
