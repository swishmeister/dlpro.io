import type {Metadata} from 'next';
import {notFound, redirect} from 'next/navigation';
import {getTeamHistory} from '@/lib/team-history';
import {teamSlug} from '@/lib/team-brand';
import TeamProfile from '@/components/nightshift/TeamProfile';

type Props = {params: Promise<{slug: string}>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const team = getTeamHistory(teamSlug((await params).slug));
  return {title: team ? `${team.name} · DLPRO` : 'Team unavailable · DLPRO'};
}

export default async function TeamPage({params}: Props) {
  const {slug} = await params;
  const canonical = teamSlug(slug);
  const team = getTeamHistory(canonical);
  if (!team) notFound();
  if (slug !== canonical) redirect(`/teams/${canonical}`);
  return <TeamProfile team={team}/>;
}
