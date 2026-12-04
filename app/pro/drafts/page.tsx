import type {Metadata} from 'next';
import DraftStats from '@/components/nightshift/DraftStats';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import {draftGames, draftHeroes, draftPatches} from '@/lib/draft-stats';

export const metadata: Metadata = {title: 'Draft stats · Pro Hub · DLPRO'};

export default function DraftsPage() {
  const games = draftGames();
  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current="drafts"/>
    <h1 className="sr-only">Pro Hub: draft stats</h1>
    <DraftStats games={games} heroes={draftHeroes(games)} patches={draftPatches(games)}/>
  </main></div>;
}
