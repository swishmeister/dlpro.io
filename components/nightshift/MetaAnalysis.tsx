'use client';

import {ArrowDown, ArrowUp, Table2, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {regionOptions} from '@/lib/draft-filters';
import {limitedInfoRules, metaSummary, type MetaGame, type MetaHeroRow} from '@/lib/pro-meta';
import {proTrendRules, rankHeroTiers, type RankedHero} from '@/lib/ranked';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {winRateColor} from '@/lib/win-rate-color';
import HeroTierList from './HeroTierList';
import MultiSelect, {TierMultiSelect} from './MultiSelect';
import FilterMenu, {FilterMenuRow} from './FilterMenu';

const percent = new Intl.NumberFormat('en-US', {style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1});
const decimal = new Intl.NumberFormat('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});
const whole = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
const tierOrder = ['S', 'A', 'B', 'C', 'D', 'F', 'U'];

type SortKey = 'hero' | 'tier' | Exclude<keyof MetaHeroRow, 'hero'>;
type Row = MetaHeroRow & {tier: string};
type Column = {key: SortKey; label: string; title: string; format: (row: Row) => string; color?: (row: Row) => string | undefined};

const show = (value: number | null, format: (value: number) => string) => value === null ? '—' : format(value);
const columns: Column[] = [
  {key: 'games', label: 'Picks', title: 'Games played', format: row => whole.format(row.games)},
  {key: 'pickRate', label: 'Pick %', title: 'Share of games the hero was played in', format: row => percent.format(row.pickRate)},
  {key: 'winRate', label: 'Win %', title: 'Win rate', format: row => show(row.winRate, value => percent.format(value)),
    color: row => row.winRate === null ? undefined : winRateColor(row.winRate)},
  {key: 'banRate', label: 'Ban %', title: 'Share of games with known bans that banned the hero', format: row => show(row.banRate, value => percent.format(value))},
  {key: 'contestRate', label: 'Contest %', title: 'Share of games with known bans in which the hero was picked or banned',
    format: row => show(row.contestRate, value => percent.format(value))},
  {key: 'kills', label: 'K', title: 'Average kills', format: row => show(row.kills, value => decimal.format(value))},
  {key: 'deaths', label: 'D', title: 'Average deaths', format: row => show(row.deaths, value => decimal.format(value))},
  {key: 'assists', label: 'A', title: 'Average assists', format: row => show(row.assists, value => decimal.format(value))},
  {key: 'kda', label: 'KDA', title: '(Kills + assists) / deaths', format: row => show(row.kda, value => decimal.format(value))},
  {key: 'soulsPerMinute', label: 'Souls/min', title: 'Net worth per minute', format: row => show(row.soulsPerMinute, value => whole.format(value))},
  {key: 'damagePerMinute', label: 'Dmg/min', title: 'Hero damage per minute', format: row => show(row.damagePerMinute, value => whole.format(value))},
  {key: 'objectivePerMinute', label: 'Obj/min', title: 'Objective damage per minute', format: row => show(row.objectivePerMinute, value => whole.format(value))},
  {key: 'healingPerMinute', label: 'Heal/min', title: 'Healing per minute, where builds recorded it', format: row => show(row.healingPerMinute, value => whole.format(value))},
  {key: 'mvpRate', label: 'MVP %', title: 'Share of the hero’s games where its player was MVP', format: row => show(row.mvpRate, value => percent.format(value))},
  {key: 'duration', label: 'Avg length', title: 'Average game length', format: row => show(row.duration, minutes)},
];

function compare(a: Row, b: Row, key: SortKey) {
  if (key === 'hero') return a.hero.name.localeCompare(b.hero.name);
  if (key === 'tier') return tierOrder.indexOf(a.tier) - tierOrder.indexOf(b.tier);
  const x = a[key] as number | null, y = b[key] as number | null;
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return x - y;
}

const countBy = (games: MetaGame[], key: (game: MetaGame) => string) => {
  const counts = new Map<string, number>();
  for (const game of games) counts.set(key(game), (counts.get(key(game)) ?? 0) + 1);
  return counts;
};

export default function MetaAnalysis({games, patches, roster}: {
  games: MetaGame[]; patches: {id: string; name: string}[]; roster: RankedHero[];
}) {
  // Patches: any mix, the newest by default (null is every patch).
  const latest = patches[0]?.id;
  const defaultPatches = latest ? [latest] : null;
  const [chosenPatches, setChosenPatches] = useState<string[] | null>(defaultPatches);
  const [regions, setRegions] = useState<string[] | null>(null);
  const [tiers, setTiers] = useState<string[] | null>(null);
  const [sort, setSort] = useState<{key: SortKey; descending: boolean}>({key: 'tier', descending: false});
  const [showUnpicked, setShowUnpicked] = useState(false);
  const [view, setView] = useState<'tiers' | 'table'>('tiers');

  // Each filter's counts come from the filters before it: patch, then region, then tier.
  const patchCounts = useMemo(() => countBy(games, game => game.patch), [games]);
  const inPatch = useMemo(() => games.filter(game => !chosenPatches || chosenPatches.includes(game.patch)), [games, chosenPatches]);
  const inRegion = useMemo(() => inPatch.filter(game => !regions || regions.includes(game.region)), [inPatch, regions]);
  const shown = useMemo(() => inRegion.filter(game => !tiers || tiers.includes(game.tier)), [inRegion, tiers]);
  const patch = useMemo(() => metaSummary(shown, roster), [shown, roster]);
  const chosenNames = patches.filter(entry => !chosenPatches || chosenPatches.includes(entry.id)).map(entry => entry.name);
  const patchName = !chosenPatches ? 'All patches' : chosenNames.length === 1 ? chosenNames[0] : `${chosenNames.length} patches`;

  const rows = useMemo(() => {
    const tiers = new Map(rankHeroTiers(patch.trends, roster, proTrendRules).flatMap(group => group.heroes.map(entry => [entry.hero.id, group.tier])));
    const score = new Map(patch.trends.map(trend => [trend.hero.id, trend.score]));
    return patch.rows
      .filter(row => showUnpicked || row.games > 0)
      .map(row => ({...row, tier: tiers.get(row.hero.id) ?? 'U'}))
      .sort((a, b) => {
        const order = compare(a, b, sort.key) * (sort.descending ? -1 : 1);
        // Within a tier, the better score first; otherwise more games first.
        return order || (score.get(b.hero.id) ?? -Infinity) - (score.get(a.hero.id) ?? -Infinity) || b.games - a.games;
      });
  }, [patch, roster, sort, showUnpicked]);

  if (!patches.length) return <div className="ranked-empty"><strong>No pro matches yet.</strong></div>;
  const patchChanged = String(chosenPatches) !== String(defaultPatches);
  const active = Number(patchChanged) + Number(regions !== null) + Number(tiers !== null);

  const filters = <FilterMenu active={active}>
    <FilterMenuRow label="Patch">
      <MultiSelect className="multi-select-wide patch-filter" label="Filter by patch" noun={['patch', 'patches']} selected={chosenPatches}
        options={patches.map(entry => ({id: entry.id, label: entry.name, count: patchCounts.get(entry.id) ?? 0}))}
        onChange={setChosenPatches}/>
    </FilterMenuRow>
    <FilterMenuRow label="Region">
      <MultiSelect label="Filter by region" noun={['region', 'regions']} selected={regions}
        options={regionOptions.map(option => ({...option, count: countBy(inPatch, game => game.region).get(option.id) ?? 0}))}
        onChange={setRegions}/>
    </FilterMenuRow>
    <FilterMenuRow label="Tier">
      <TierMultiSelect label="Filter by tournament tier" selected={tiers}
        counts={Object.fromEntries(countBy(inRegion, game => game.tier))} onChange={setTiers}/>
    </FilterMenuRow>
    {view === 'table' && <FilterMenuRow label="Heroes">
      <label className="meta-table-toggle">
        <input type="checkbox" checked={showUnpicked} onChange={event => setShowUnpicked(event.target.checked)}/>
        Show unpicked heroes
      </label>
    </FilterMenuRow>}
    <button type="button" className="draft-clear filter-menu-clear" disabled={!active}
      onClick={() => { setChosenPatches(defaultPatches); setRegions(null); setTiers(null); }}>
      <X size={14} aria-hidden="true"/>Reset filters
    </button>
  </FilterMenu>;

  const sortBy = (key: SortKey) => setSort(current => current.key === key
    ? {key, descending: !current.descending}
    : {key, descending: key !== 'hero' && key !== 'tier'});
  const header = (key: SortKey, label: string, title?: string) => <th key={key} title={title}
    aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined}>
    <button type="button" onClick={() => sortBy(key)}>
      {label}
      {sort.key === key && (sort.descending ? <ArrowDown size={12} aria-hidden="true"/> : <ArrowUp size={12} aria-hidden="true"/>)}
    </button>
  </th>;

  const thinHeroes = patch.heroPool > 0 && patch.thinHeroes / patch.heroPool > limitedInfoRules.thinHeroShare;
  const missingDrafts = patch.events > 0 && patch.eventsWithoutDrafts / patch.events > limitedInfoRules.missingDraftShare;
  const warnings = <>
    {thinHeroes && <p className="meta-warning" role="note">
      <span><strong>Limited information:</strong> {patch.thinHeroes} of {patch.heroPool} heroes have fewer
        than {limitedInfoRules.heroGames} games with these filters, so tiers can shift a lot as more games are played.</span>
    </p>}
    {missingDrafts && <p className="meta-warning" role="note">
      <span><strong>Limited draft data:</strong> {patch.eventsWithoutDrafts} of {patch.events} tournaments with these filters
        are missing draft data (picks and bans), so ban rates, contest rates and the tiers that lean on them are less reliable.</span>
    </p>}
  </>;

  // The view switch sits left of the Filters button, at the top right of whichever view is showing.
  const controls = <div className="meta-controls">
    <div className="rank-history-views" role="group" aria-label="Meta analysis view">
      <button type="button" aria-pressed={view === 'tiers'} onClick={() => setView('tiers')}>Tier list</button>
      <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={14} aria-hidden="true"/>Table</button>
    </div>
    {filters}
  </div>;

  return <div className="meta-analysis">
    {warnings}
    {view === 'tiers' && <HeroTierList sample="pro" trends={patch.trends} heroes={roster} patch={chosenPatches?.join(',') ?? ''} patchSelect={controls}
      matchTotal={patch.games} banMatchTotal={patch.banGames}/>}

    {view === 'table' && <section className="meta-table-section" aria-labelledby="meta-table-title">
      <header className="ranked-tier-header">
        <div className="ranked-tier-heading">
          <h2 id="meta-table-title">Hero stats</h2>
          <p className="meta-table-note">{patchName} · {whole.format(patch.games)} pro games
            {patch.banGames > 0 && ` · bans known for ${whole.format(patch.banGames)}`} · Click a column to sort</p>
        </div>
        {controls}
      </header>
      <div className="meta-table-scroll">
        <table className="meta-table">
          <thead><tr>
            {header('hero', 'Hero')}
            {header('tier', 'Tier')}
            {columns.map(column => header(column.key, column.label, column.title))}
          </tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.hero.id}>
              <th scope="row">
                <a href={`/heroes/${row.hero.id}`} target="_self">
                  {row.hero.image && <img src={heroMinimapIcon(row.hero.id, row.hero.image)} width={28} height={28} alt="" loading="lazy"/>}
                  {row.hero.name}
                </a>
              </th>
              <td><span className="meta-tier" data-tier={row.tier}>{row.tier}</span></td>
              {columns.map(column => <td key={column.key} style={{color: column.color?.(row)}}>{column.format(row)}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>}
  </div>;
}
