import TrackedBuilds from '@/components/nightshift/TrackedBuilds';

export const metadata = {title: 'Ranked matches · DLPRO'};

type PageProps = {searchParams: Promise<Record<string, string | string[] | undefined>>};

/** ?view=tiers opens the hero tier list (linked from the home page's Ranked meta box). */
export default async function RankedPage({searchParams}: PageProps) {
  const {view} = await searchParams;
  return <main><TrackedBuilds initialView={view === 'tiers' ? 'tiers' : undefined}/></main>;
}
