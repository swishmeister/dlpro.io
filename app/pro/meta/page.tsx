import type {Metadata} from 'next';
import MetaAnalysis from '@/components/nightshift/MetaAnalysis';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import {proMetaGames} from '@/lib/pro-meta-data';
import '@/app/meta-analysis.css';

export const metadata: Metadata = {title: 'Meta analysis · Pro Hub · DLPRO'};

export default function MetaPage() {
  const {games, patches, roster} = proMetaGames();
  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current="meta"/>
    <h1 className="sr-only">Pro Hub: meta analysis</h1>
    <MetaAnalysis games={games} patches={patches} roster={roster}/>
  </main></div>;
}
