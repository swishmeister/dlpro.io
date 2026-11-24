import type {Metadata} from 'next';
import ScrimArchive from '@/components/nightshift/ScrimArchive';
import {getScrimStandings} from '@/lib/night-shift-standings';
import snapshot from '@/lib/data/scrims.json';

export const metadata: Metadata = {title: 'Scrims · DLPRO'};

export default function ScrimsPage() {
  return <ScrimArchive teams={snapshot.teams} matches={snapshot.matches} standings={getScrimStandings()}/>;
}
