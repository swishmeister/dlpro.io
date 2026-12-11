import {notFound} from 'next/navigation';
import TrackedBuilds from '@/components/nightshift/TrackedBuilds';
import {getCompetitiveHeroMatches} from '@/lib/competitive-history';
import {heroes} from '@/lib/data/catalog.json';
import {defaultProFilter, readProFilter} from '@/lib/draft-filters';
import {patchAt, proGames} from '@/lib/pro-picks';
import type {RankedHero} from '@/lib/ranked';

type SearchParams = Record<string, string | string[] | undefined>;
type PageProps = {params: Promise<{id: string}>; searchParams: Promise<SearchParams>};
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
  const query = await searchParams;
  // The Pro tab shows official matches only unless the address picks match types (kind=).
  const proFilter = query.kind === undefined ? {...readProFilter(query), kinds: defaultProFilter.kinds} : readProFilter(query);
  const patch = typeof query.patch === 'string' ? query.patch : undefined;
  // Each pro match carries its tournament, tier and region for the Pro tab's filters (scrims have none).
  const proMatches = (await getCompetitiveHeroMatches(hero.id))
    .map(match => ({...match, patch: patchAt(match.playedAt), game: match.kind === 'pro' ? proGames[match.matchId] : undefined}));
  return <main><TrackedBuilds key={hero.id} hero={hero} initialPatch={patch} initialMatchType={query.type === 'pro' ? 'pro' : 'ranked'}
    initialProFilter={proFilter} proMatches={proMatches}/></main>;
}
