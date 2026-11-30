import {notFound} from 'next/navigation';
import TrackedBuilds from '@/components/nightshift/TrackedBuilds';
import {getCompetitiveHeroMatches} from '@/lib/competitive-history';
import {heroes} from '@/lib/data/catalog.json';
import {patchAt} from '@/lib/pro-picks';
import type {RankedHero} from '@/lib/ranked';

type PageProps = {params: Promise<{id: string}>; searchParams: Promise<{patch?: string | string[]}>};
const catalog: Readonly<Record<string, RankedHero | undefined>> = heroes;

function getHero(id: string) {
  return /^[1-9]\d*$/.test(id) ? catalog[id] : undefined;
}

export async function generateMetadata({params}: PageProps) {
  const hero = getHero((await params).id);
  return {title: hero ? `${hero.name} matches · DLPRO` : 'Hero unavailable · DLPRO'};
}

export default async function HeroPage({params, searchParams}: PageProps) {
  const hero = getHero((await params).id);
  if (!hero) notFound();
  const {patch} = await searchParams;
  return <main><TrackedBuilds key={hero.id} hero={hero} initialPatch={typeof patch === 'string' ? patch : undefined}
    proMatches={getCompetitiveHeroMatches(hero.id).map(match => ({...match, patch: patchAt(match.playedAt)}))}/></main>;
}
