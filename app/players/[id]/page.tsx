import {notFound} from 'next/navigation';
import PlayerProfile from '@/components/nightshift/PlayerProfile';
import {getPlayerHistory, getPlayerName} from '@/lib/player-history';

type PageProps = {params: Promise<{id: string}>; searchParams: Promise<{hero?: string | string[]; type?: string | string[]; match?: string | string[]}>};

export async function generateMetadata({params}: PageProps) {
  const {id} = await params;
  const name = getPlayerName(id);
  return {title: name ? `${name} · DLPRO` : 'Player unavailable · DLPRO'};
}

export default async function ProfilePage({params, searchParams}: PageProps) {
  const {id} = await params;
  const player = await getPlayerHistory(id);
  if (!player) notFound();
  const {hero, type, match} = await searchParams;
  const initialHero = typeof hero === 'string' && player.matches.some(match => String(match.hero.id) === hero) ? hero : '';
  const initialType = type === 'ranked' || type === 'pro' ? type : 'all';
  // ?match= (repeatable): the Pro tab opens on the series those games belong to, as from a series' player list.
  const seriesOf = new Map(player.matches.flatMap(entry => entry.kind === 'ranked' ? [] : [[entry.matchId, entry.event.series?.id ?? entry.matchId] as const]));
  const initialSeries = [...new Set((Array.isArray(match) ? match : match ? [match] : []).flatMap(value => value.split(','))
    .flatMap(value => seriesOf.has(value) ? [seriesOf.get(value)!] : []))];
  return <PlayerProfile key={`${id}:${initialHero}:${initialType}:${initialSeries.join(',')}`} player={player} initialHero={initialHero}
    initialType={initialSeries.length ? 'pro' : initialType} initialSeries={initialSeries.length ? initialSeries : null}/>;
}
