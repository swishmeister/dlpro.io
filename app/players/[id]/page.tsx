import {notFound} from 'next/navigation';
import PlayerProfile from '@/components/nightshift/PlayerProfile';
import {getPlayerHistory} from '@/lib/player-history';

type PageProps = {params: Promise<{id: string}>};

export async function generateMetadata({params}: PageProps) {
  const {id} = await params;
  const player = getPlayerHistory(id);
  return {title: player ? `${player.name} · DLPRO` : 'Player unavailable · DLPRO'};
}

export default async function ProfilePage({params}: PageProps) {
  const {id} = await params;
  const player = getPlayerHistory(id);
  if (!player) notFound();
  return <PlayerProfile player={player}/>;
}
