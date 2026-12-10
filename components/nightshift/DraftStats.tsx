'use client';

import {Table2, X} from 'lucide-react';
import {useMemo, useState, type CSSProperties} from 'react';
import {draftHeroHref, regionOptions, type DraftFilter} from '@/lib/draft-filters';
import MultiSelect, {TierMultiSelect} from './MultiSelect';
import type {DraftGame, DraftHero} from '@/lib/draft-stats';
import HeroPriority from './HeroPriority';
import FilterMenu, {FilterMenuRow} from './FilterMenu';

type Row = {hero: DraftHero; picked: number; picks: number; wins: number; scored: number; banned: number; present: number};
type SortKey = 'hero' | 'pick' | 'ban' | 'presence' | 'win';
const percent = (value: number, total: number) => total ? `${(value * 100 / total).toFixed(1)}%` : '—';
const defaultTiers = ['A', 'B'];

/* Per hero, over the games shown: picks (a game counts once even if both teams took the hero), bans,
   presence (picked or banned in the game) and win rate when picked (each team's pick scored on its own). */
function heroRows(games: DraftGame[], heroes: DraftHero[]) {
  const rows = new Map<number, Row>(heroes.map(hero => [hero.id, {hero, picked: 0, picks: 0, wins: 0, scored: 0, banned: 0, present: 0}]));
  for (const game of games) {
    const picked = new Set<number>(), banned = new Set<number>();
    for (const side of game.sides) {
      for (const id of side.picks) {
        picked.add(id);
        const row = rows.get(id);
        if (!row) continue;
        row.picks++;
        if (side.won !== null) { row.scored++; if (side.won) row.wins++; }
      }
      for (const id of side.bans ?? []) banned.add(id);
    }
    for (const id of picked) { const row = rows.get(id); if (row) row.picked++; }
    for (const id of banned) { const row = rows.get(id); if (row) row.banned++; }
    for (const id of new Set([...picked, ...banned])) { const row = rows.get(id); if (row) row.present++; }
  }
  return [...rows.values()];
}

const sorters: Record<SortKey, (a: Row, b: Row) => number> = {
  hero: (a, b) => a.hero.name.localeCompare(b.hero.name),
  pick: (a, b) => b.picked - a.picked,
  ban: (a, b) => b.banned - a.banned,
  presence: (a, b) => b.present - a.present,
  // Heroes picked more often first among equal win rates; unscored heroes last.
  win: (a, b) => (b.scored ? b.wins / b.scored : -1) - (a.scored ? a.wins / a.scored : -1) || b.scored - a.scored,
};

/** The default view: the newest patch, A- and B-tier events. Opened for a series, every filter but the series is open. */
export function defaultDraftFilter(patches: {id: string}[], series?: string[]): DraftFilter {
  return series?.length
    ? {patches: null, regions: null, tiers: null, events: null, series, teams: null}
    : {patches: patches[0] ? [patches[0].id] : null, regions: null, tiers: defaultTiers, events: null, series: null, teams: null};
}


/** A choice later filters have ruled out is dropped; if none of it is left, that filter goes back to all. */
const kept = (selected: string[] | null, ids: string[]) => {
  if (!selected?.length) return selected;
  const still = selected.filter(id => ids.includes(id));
  return still.length ? still : null;
};
const countBy = (games: DraftGame[], key: (game: DraftGame) => string) => {
  const counts = new Map<string, number>();
  for (const game of games) counts.set(key(game), (counts.get(key(game)) ?? 0) + 1);
  return counts;
};

export default function DraftStats({games, heroes, patches, initialSeries}: {
  games: DraftGame[]; heroes: DraftHero[]; patches: {id: string; name: string}[];
  /** Series ids from the page address (a series' "Draft stats" button): the page opens on just those series. */
  initialSeries?: string[];
}) {
  const [filter, setFilter] = useState<DraftFilter>(() => defaultDraftFilter(patches, initialSeries));
  const [sort, setSort] = useState<SortKey>('presence');
  const [view, setView] = useState<'table' | 'priority'>('priority');

  // Each filter's choices and game counts come from the games under the filters before it, so a list only offers
  // what's there: patch, region, tier, tournament, series, then team.
  const inPatch = useMemo(() => games.filter(game => !filter.patches || filter.patches.includes(game.patch)), [games, filter.patches]);
  const inRegion = useMemo(() => inPatch.filter(game => !filter.regions || filter.regions.includes(game.region)), [inPatch, filter.regions]);
  const inTiers = useMemo(() => inRegion.filter(game => !filter.tiers || filter.tiers.includes(game.tier)), [inRegion, filter.tiers]);
  const eventCounts = useMemo(() => countBy(inTiers, game => game.event), [inTiers]);
  const events = kept(filter.events, [...eventCounts.keys()]);
  const inEvents = useMemo(() => inTiers.filter(game => !events || events.includes(game.event)), [inTiers, events]);
  const seriesCounts = useMemo(() => countBy(inEvents, game => game.series), [inEvents]);
  const seriesLabels = new Map(inEvents.map(game => [game.series, `${game.seriesLabel} · ${game.event}`]));
  const series = kept(filter.series, [...seriesCounts.keys()]);
  const shown = useMemo(() => inEvents.filter(game => !series || series.includes(game.series)), [inEvents, series]);
  const teamCounts = new Map<string, number>();
  for (const game of shown) for (const side of game.sides) teamCounts.set(side.team, (teamCounts.get(side.team) ?? 0) + 1);
  const teamIds = [...teamCounts.keys()].sort((a, b) => a.localeCompare(b));
  const current: DraftFilter = {...filter, events, series, teams: kept(filter.teams, teamIds)};
  const change = (next: Partial<DraftFilter>) => setFilter({...current, ...next});

  const rows = useMemo(() => heroRows(shown, heroes).sort((a, b) => sorters[sort](a, b) || sorters.presence(a, b) || sorters.hero(a, b)),
    [shown, heroes, sort]);
  const absent = rows.filter(row => !row.present).length;
  // Reset goes back to the default view (the newest patch, A- and B-tier events); the badge counts what differs from it.
  const defaults = defaultDraftFilter(patches);
  const active = (Object.keys(current) as (keyof DraftFilter)[]).filter(key => String(current[key]) !== String(defaults[key])).length;
  /** A hero's page, opened on its Pro tab with the filters in view (the team only applies to the priority board). */
  const heroHref = (heroId: number) => draftHeroHref(heroId, {...current, teams: view === 'priority' ? current.teams : null},
    [...new Set(shown.map(game => game.event))]);
  const header = (key: SortKey, label: string, title?: string) => <th scope="col" aria-sort={sort === key ? (key === 'hero' ? 'ascending' : 'descending') : undefined}>
    <button type="button" onClick={() => setSort(key)} title={title ?? `Sort by ${label.toLowerCase()}`} aria-pressed={sort === key}>{label}</button>
  </th>;
  const patchCounts = countBy(games, game => game.patch);
  const regionCounts = countBy(inPatch, game => game.region);
  const drafts = shown.flatMap(game => game.sides.filter(side => !current.teams || current.teams.includes(side.team))
    .map(side => ({game: game.id, label: game.label, ...side})));

  const priority = view === 'priority' && shown.length > 0;
  const controls = <div className="ranked-filters draft-filters">
    <div className="rank-history-views draft-views" role="group" aria-label="Draft stats view">
      <button type="button" aria-pressed={view === 'priority'} onClick={() => setView('priority')}>Hero priority</button>
      <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={14} aria-hidden="true"/>Table</button>
    </div>
    <FilterMenu active={active}>
      <FilterMenuRow label="Patch">
        <MultiSelect className="multi-select-wide patch-filter" label="Filter drafts by patch" noun={['patch', 'patches']} selected={current.patches}
          options={patches.map(option => ({id: option.id, label: option.name, count: patchCounts.get(option.id) ?? 0}))}
          onChange={patches => change({patches})}/>
      </FilterMenuRow>
      <FilterMenuRow label="Region">
        <MultiSelect label="Filter drafts by region" noun={['region', 'regions']} selected={current.regions}
          options={regionOptions.map(option => ({...option, count: regionCounts.get(option.id) ?? 0}))} onChange={regions => change({regions})}/>
      </FilterMenuRow>
      <FilterMenuRow label="Tier">
        <TierMultiSelect label="Filter drafts by tournament tier" selected={current.tiers}
          counts={Object.fromEntries(countBy(inRegion, game => game.tier))} onChange={tiers => change({tiers})}/>
      </FilterMenuRow>
      <FilterMenuRow label="Tournament">
        <MultiSelect className="multi-select-wide compact-filter" label="Filter drafts by tournament" noun={['tournament', 'tournaments']} selected={current.events}
          options={[...eventCounts].map(([id, count]) => ({id, label: id, count}))} onChange={chosen => change({events: chosen})}/>
      </FilterMenuRow>
      {/* Series only once tournaments are chosen, or when the other filters leave a single tournament, or a series is
          already picked (a series' "Draft stats" button), so the list stays short. */}
      {Boolean(current.events?.length || eventCounts.size === 1 || current.series) && <FilterMenuRow label="Series">
        <MultiSelect className="multi-select-wide" label="Filter drafts by series"
          noun={['series', 'series']} selected={current.series}
          options={[...seriesCounts].map(([id, count]) => ({id, label: seriesLabels.get(id) ?? id, count}))} onChange={chosen => change({series: chosen})}/>
      </FilterMenuRow>}
      {view === 'priority' && teamIds.length > 1 && <FilterMenuRow label="Team">
        <MultiSelect className="multi-select-wide" label="Show these teams' drafts"
          noun={['team', 'teams']} selected={current.teams} options={teamIds.map(id => ({id, label: id, count: teamCounts.get(id)}))}
          onChange={teams => change({teams})}/>
      </FilterMenuRow>}
      <button type="button" className="draft-clear filter-menu-clear" onClick={() => setFilter(defaults)} disabled={!active}>
        <X size={14} aria-hidden="true"/>Reset filters
      </button>
    </FilterMenu>
  </div>;

  return <section className="draft-stats" aria-labelledby="draft-stats-title">
    <header className="draft-stats-head">
      <div>
        <h2 id="draft-stats-title">Hero draft stats</h2>
        <p>{shown.length} official {shown.length === 1 ? 'game' : 'games'} with full drafts · picks and bans from Liquipedia
          {shown.length > 0 && absent > 0 && <> · {absent} {absent === 1 ? 'hero' : 'heroes'} never picked or banned</>}</p>
      </div>
    </header>
    {/* The table view keeps the switch and Filters on a line of their own, where the priority view puts its legend, so
        they don't move when the view changes. */}
    {!priority && <div className="priority-toolbar draft-table-toolbar">{controls}</div>}
    {priority ? <HeroPriority roster={heroes} team="" heading={false} compact heroHref={heroHref} drafts={drafts} controls={controls}/>
    : shown.length ? <div className="draft-table-wrap"><table className="draft-table">
      <thead><tr>
        {header('hero', 'Hero')}
        {header('pick', 'Picked', 'Sort by pick rate: games the hero was picked in')}
        {header('ban', 'Banned', 'Sort by ban rate: games the hero was banned in')}
        {header('presence', 'Presence', 'Sort by presence: games the hero was picked or banned in')}
        {header('win', 'Win rate', 'Sort by win rate when picked')}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.hero.id} data-absent={!row.present || undefined}>
        <th scope="row"><a href={heroHref(row.hero.id)} target="_self"><img src={row.hero.icon} alt="" loading="lazy"/>{row.hero.name}</a></th>
        <td><strong>{percent(row.picked, shown.length)}</strong><small>{row.picked}</small></td>
        <td><strong>{percent(row.banned, shown.length)}</strong><small>{row.banned}</small></td>
        <td className="draft-presence" style={{'--presence': `${shown.length ? row.present * 100 / shown.length : 0}%`} as CSSProperties}>
          <strong>{percent(row.present, shown.length)}</strong><small>{row.present}</small>
        </td>
        <td><strong>{percent(row.wins, row.scored)}</strong><small>{row.scored ? `${row.wins}–${row.scored - row.wins}` : '—'}</small></td>
      </tr>)}</tbody>
    </table></div>
      : <p className="empty-state">No drafted games for these filters.</p>}
    {view === 'table' && <p className="archive-note">Rates are out of all games shown. Win rate counts each team that picked the hero. Dimmed heroes weren&apos;t picked or banned in these games.</p>}
  </section>;
}
