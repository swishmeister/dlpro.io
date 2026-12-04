import {notFound} from 'next/navigation';
import PlayerProfile from '@/components/nightshift/PlayerProfile';
import {getPlayerHistory, getPlayerName} from '@/lib/player-history';

type PageProps = {params: Promise<{id: string}>; searchParams: Promise<{hero?: string | string[]; type?: string | string[]}>};

export async function generateMetadata({params}: PageProps) {
  const {id} = await params;
  const name = getPlayerName(id);
  return {title: name ? `${name} · DLPRO` : 'Player unavailable · DLPRO'};
}

export default async function ProfilePage({params, searchParams}: PageProps) {
  const {id} = await params;
  const player = await getPlayerHistory(id);
  if (!player) notFound();
  const {hero, type} = await searchParams;
  const initialHero = typeof hero === 'string' && player.matches.some(match => String(match.hero.id) === hero) ? hero : '';
  const initialType = type === 'ranked' || type === 'pro' ? type : 'all';
  return <PlayerProfile key={`${id}:${initialHero}:${initialType}`} player={player} initialHero={initialHero} initialType={initialType}/>;
}
