'use client';

import {useState, type ReactNode} from 'react';
import {X} from 'lucide-react';
import {regionOptions} from '@/lib/draft-filters';
import FilterMenu, {FilterMenuRow} from './FilterMenu';
import MultiSelect, {TierMultiSelect} from './MultiSelect';
import ShowMoreList from './ShowMoreList';

/** One tournament row, rendered on the server, with what the filters need to know about it. */
export type TournamentRow = {
  key: string; section: 'ongoing' | 'upcoming' | 'past';
  /** NA, EU or International (a tournament with no listed region). */
  regions: string[];
  /** Its tier, or '' when it has none. */
  tier: string;
  row: ReactNode;
};
type Filter = {regions: string[] | null; tiers: string[] | null};
const noFilter: Filter = {regions: null, tiers: null};
const passes = (selected: string[] | null, values: string[]) => !selected || values.some(value => selected.includes(value));
function countBy(rows: TournamentRow[], keys: (row: TournamentRow) => string[]) {
  const counts: Record<string, number> = {};
  for (const row of rows) for (const key of keys(row)) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

/* The Upcoming tab's list (see UpcomingTournaments) with the site's Filters menu at the top right: region and
   tier, each taking any mix. Counts are tournaments; the tier list counts those the region filter leaves. */
export default function UpcomingTournamentList({rows, pastStep, emptyUpcoming}: {
  rows: TournamentRow[]; pastStep: number; emptyUpcoming: ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>(noFilter);
  const byRegion = rows.filter(row => passes(filter.regions, row.regions));
  const shown = byRegion.filter(row => passes(filter.tiers, [row.tier]));
  const regionCounts = countBy(rows, row => row.regions);
  const tierCounts = countBy(byRegion, row => [row.tier]);
  const active = Number(filter.regions !== null) + Number(filter.tiers !== null);
  const section = (name: TournamentRow['section']) => shown.filter(row => row.section === name);
  const ongoing = section('ongoing'), upcoming = section('upcoming'), past = section('past');

  return <div className="upcoming-tournaments">
    <div className="upcoming-filters">
      <FilterMenu active={active}>
        <FilterMenuRow label="Region">
          <MultiSelect label="Filter tournaments by region" noun={['region', 'regions']} selected={filter.regions}
            options={regionOptions.map(option => ({...option, count: regionCounts[option.id] ?? 0}))}
            onChange={regions => setFilter(current => ({...current, regions}))}/>
        </FilterMenuRow>
        <FilterMenuRow label="Tier">
          <TierMultiSelect label="Filter tournaments by tier" selected={filter.tiers} counts={tierCounts}
            onChange={tiers => setFilter(current => ({...current, tiers}))}/>
        </FilterMenuRow>
        <button type="button" className="draft-clear filter-menu-clear" onClick={() => setFilter(noFilter)} disabled={!active}>
          <X size={14} aria-hidden="true"/>Reset filters
        </button>
      </FilterMenu>
    </div>
    {ongoing.length > 0 && <section aria-labelledby="tournaments-ongoing">
      <h2 id="tournaments-ongoing">In progress</h2>
      <ol>{ongoing.map(row => <li key={row.key}>{row.row}</li>)}</ol>
    </section>}
    <section aria-labelledby="tournaments-upcoming">
      <h2 id="tournaments-upcoming">Upcoming tournaments</h2>
      {upcoming.length ? <ol>{upcoming.map(row => <li key={row.key}>{row.row}</li>)}</ol>
        : active ? <p className="upcoming-tournaments-empty">No upcoming tournaments match these filters.</p> : emptyUpcoming}
    </section>
    {past.length > 0 && <section aria-labelledby="tournaments-past">
      <h2 id="tournaments-past">Past tournaments</h2>
      {/* Keyed by the filter so a change starts the list over at its first few. */}
      <ShowMoreList key={JSON.stringify(filter)} step={pastStep} noun={['tournament', 'tournaments']}
        items={past.map(row => <li key={row.key}>{row.row}</li>)}/>
    </section>}
  </div>;
}
