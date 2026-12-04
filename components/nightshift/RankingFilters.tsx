import type {ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';
import type {RankingPatch} from '@/lib/team-ranking-history';
import RankingDatePicker from './RankingDatePicker';

export type RankingFilterMode = 'patch' | 'date';

const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleString('en-US', {month: 'long', timeZone: 'UTC'});

function DateLinks({dates, selected, latest, href}: {dates: string[]; selected: string; latest: string; href: (date: string) => string}) {
  return <ol className="ranking-filter-dates">{dates.map(date => <li key={date}>
    <a href={href(date)} target="_self" aria-current={date === selected ? 'page' : undefined}>
      {shortDate(date)}{date === latest && <small>Latest</small>}
    </a>
  </li>)}</ol>;
}

function Summary({children}: {children: ReactNode}) {
  return <summary><span>{children}</span><ChevronDown size={15} aria-hidden="true"/></summary>;
}

/* HLTV-style filter box: pick a ranking by the patch it fell in, or by year and month.
   Native <details> dropdowns, so it all works without JavaScript; the branch holding the
   shown ranking starts open. */
export default function RankingFilters({patches, dates, selected, selectedPatch, mode, region, first, latest, href}: {
  patches: RankingPatch[]; dates: string[]; selected: string; selectedPatch?: string; mode: RankingFilterMode;
  region: string; first: string; latest: string;
  href: (date: string, mode: RankingFilterMode) => string;
}) {
  // Years and months, newest first, each holding its listed ranking dates (newest first).
  const years = new Map<string, Map<string, string[]>>();
  for (const date of [...dates].reverse()) {
    const months = years.get(date.slice(0, 4)) ?? years.set(date.slice(0, 4), new Map()).get(date.slice(0, 4))!;
    months.set(date.slice(0, 7), [...months.get(date.slice(0, 7)) ?? [], date]);
  }
  return <aside className="hub-ranking-filters" aria-label="Ranking filters">
    <h2>Filters</h2>
    <details className="ranking-filter" open={mode === 'patch' || undefined}>
      <Summary>Patch</Summary>
      <div className="ranking-filter-body">
        {patches.map(patch => <details key={patch.id} className="ranking-filter-group" open={patch.id === selectedPatch || undefined}>
          <Summary>{patch.name}</Summary>
          <DateLinks dates={patch.dates} selected={selected} latest={latest} href={date => href(date, 'patch')}/>
        </details>)}
      </div>
    </details>
    <details className="ranking-filter" open={mode === 'date' || undefined}>
      <Summary>Date</Summary>
      <div className="ranking-filter-body">
        {[...years].map(([year, months]) => <details key={year} className="ranking-filter-group" open={year === selected.slice(0, 4) || undefined}>
          <Summary>{year}</Summary>
          {[...months].map(([month, monthDates]) => <details key={month} className="ranking-filter-group ranking-filter-month" open={month === selected.slice(0, 7) || undefined}>
            <Summary>{monthName(month)}</Summary>
            <DateLinks dates={monthDates} selected={selected} latest={latest} href={date => href(date, 'date')}/>
          </details>)}
        </details>)}
        <div className="ranking-filter-day">
          <span>Any day</span>
          <RankingDatePicker key={`${region}:${selected}`} region={region} value={selected} min={first} max={latest}/>
        </div>
      </div>
    </details>
  </aside>;
}
