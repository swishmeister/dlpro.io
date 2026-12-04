import type {Metadata} from 'next';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import RankingFilters, {type RankingFilterMode} from '@/components/nightshift/RankingFilters';
import TeamRankingList from '@/components/nightshift/TeamRankingList';
import {rankingCalendar, rankingOn, rankingRegions, type RankingRegion} from '@/lib/team-ranking-history';
import {currentTime} from '@/lib/clock';
import {teamSlug} from '@/lib/team-brand';

export const metadata: Metadata = {title: 'Rankings · Pro Hub · DLPRO'};
// The latest ranking includes results up to the moment of the request.
export const dynamic = 'force-dynamic';

type PageProps = {searchParams: Promise<{region?: string | string[]; date?: string | string[]; by?: string | string[]}>};

const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'}`;
function longDate(date: string) {
  const value = new Date(`${date}T12:00:00Z`);
  return `${value.toLocaleString('en-US', {month: 'long', timeZone: 'UTC'})} ${ordinal(value.getUTCDate())}, ${value.getUTCFullYear()}`;
}
const regionNames: Record<RankingRegion, string> = {NA: 'North America', EU: 'Europe'};

/* HLTV-style rankings: a region's tournament Elo table on one ranking date, with every earlier date
   (grouped by patch in the sidebar) a link away. */
export default async function RankingsPage({searchParams}: PageProps) {
  const params = await searchParams;
  const now = currentTime();
  const {dates, patches, patchOn} = rankingCalendar(now);
  const region: RankingRegion = rankingRegions.find(entry => entry === params.region) ?? 'NA';
  // Which filter dropdown the visitor came from, so it stays open on the next page.
  const mode: RankingFilterMode = params.by === 'date' ? 'date' : 'patch';
  const first = dates[0]?.date ?? '';
  const latest = dates.at(-1)?.date ?? '';
  // Any day from the archive's first ranking to today can be picked, not only the listed ranking dates.
  const requested = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    && params.date >= first && params.date <= latest ? params.date : undefined;
  const selectedDate = requested ?? latest;
  const selected = selectedDate ? {date: selectedDate, patch: patchOn(selectedDate)} : undefined;
  // The arrows and the movement column step through the listed ranking dates around the chosen day.
  const previous = dates.findLast(entry => entry.date < selectedDate);
  const next = dates.find(entry => entry.date > selectedDate);
  const href = (options: {region?: RankingRegion; date?: string; by?: RankingFilterMode}) => {
    const query = new URLSearchParams({region: options.region ?? region});
    const date = options.date ?? selected?.date;
    if (date && date !== dates.at(-1)?.date) query.set('date', date);
    const by = options.by ?? mode;
    if (by === 'date') query.set('by', by);
    return `/pro/rankings?${query}`;
  };
  const detailsHref = (team: string) => {
    const query = new URLSearchParams({region});
    if (selectedDate !== latest) query.set('date', selectedDate);
    return `/pro/rankings/${teamSlug(team)}?${query}`;
  };
  const ranking = selected ? rankingOn(region, selected.date, previous?.date, now) : {teams: [], champion: null};

  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current="rankings"/>
    <h1 className="sr-only">Pro Hub: rankings</h1>
    <div className="hub-rankings">
      <RankingFilters patches={patches} dates={dates.map(entry => entry.date)} selected={selectedDate} selectedPatch={selected?.patch}
        mode={mode} region={region} first={first} latest={latest} href={(date, by) => href({date, by})}/>
      <section className="hub-ranking-main" aria-labelledby="ranking-title">
        <nav className="hub-ranking-tabs" aria-label="Ranking region">
          {rankingRegions.map(entry => <a key={entry} href={href({region: entry})} target="_self" aria-current={entry === region ? 'page' : undefined}>
            {entry} ranking
          </a>)}
        </nav>
        <header className="hub-ranking-head">
          <h2 id="ranking-title">{regionNames[region]} ranking{selected && <> on {longDate(selected.date)}</>}</h2>
          <div className="hub-ranking-steps">
            {previous ? <a href={href({date: previous.date})} target="_self" aria-label={`Previous ranking, ${longDate(previous.date)}`} title="Previous ranking">
              <ChevronLeft size={20} aria-hidden="true"/></a> : <span aria-hidden="true"><ChevronLeft size={20}/></span>}
            {next ? <a href={href({date: next.date})} target="_self" aria-label={`Next ranking, ${longDate(next.date)}`} title="Next ranking">
              <ChevronRight size={20} aria-hidden="true"/></a> : <span aria-hidden="true"><ChevronRight size={20}/></span>}
          </div>
        </header>
        <TeamRankingList teams={ranking.teams} hasPrevious={Boolean(previous)} detailsHref={detailsHref}/>
        <p className="archive-note">Tournament Elo from official A- and B-tier series, as it stood at the end of the day.
          A team is ranked once it has played 5 rated series. Movement compares with the listed ranking date before the one shown.</p>
      </section>
    </div>
  </main></div>;
}
