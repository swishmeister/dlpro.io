import {notFound} from 'next/navigation';
import TrackedBuilds from '@/components/nightshift/TrackedBuilds';
import {heroes} from '@/lib/data/catalog.json';
import type {RankedHero} from '@/lib/ranked';

type PageProps = {params: Promise<{id: string}>};
const catalog: Readonly<Record<string, RankedHero | undefined>> = heroes;

function getHero(id: string) {
  return /^[1-9]\d*$/.test(id) ? catalog[id] : undefined;
}

export async function generateMetadata({params}: PageProps) {
  const hero = getHero((await params).id);
  return {title: hero ? `${hero.name} ranked builds · DLPRO` : 'Hero unavailable · DLPRO'};
}

export default async function HeroPage({params}: PageProps) {
  const hero = getHero((await params).id);
  if (!hero) notFound();
  return <main><TrackedBuilds key={hero.id} hero={hero}/></main>;
}
