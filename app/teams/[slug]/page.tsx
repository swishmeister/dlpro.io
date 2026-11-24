import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getTeamHistory} from '@/lib/team-history';
import TeamProfile from '@/components/nightshift/TeamProfile';

type Props = {params: Promise<{slug: string}>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const team = getTeamHistory((await params).slug);
  return {title: team ? `${team.name} · DLPRO` : 'Team unavailable · DLPRO'};
}

export default async function TeamPage({params}: Props) {
  const team = getTeamHistory((await params).slug);
  if (!team) notFound();
  return <TeamProfile team={team}/>;
}
