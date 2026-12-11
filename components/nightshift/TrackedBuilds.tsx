'use client';

import PatchNotice from './PatchNotice';
import SelectMenu from './SelectMenu';

import {useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {ArrowDown, ArrowUp, ChevronDown, ChevronUp, X} from 'lucide-react';
import type {CompetitiveHistoryMatch} from '@/lib/competitive-history';
import CompetitiveMatchCard from './CompetitiveMatchCard';
import MultiSelect, {TierMultiSelect} from './MultiSelect';
import FilterMenu, {FilterMenuRow} from './FilterMenu';
import {defaultProFilter, inProFilter, kindOptions, noProFilter, regionOptions, type MatchKind, type ProFilter, type ProGame} from '@/lib/draft-filters';
import HeroStats from './HeroStats';
import HeroTierList from './HeroTierList';
import MatchCard from './MatchCard';
import draftHeroes from '@/lib/data/draft-heroes.json';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {winRateColor} from '@/lib/win-rate-color';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import type {ProPickSample} from '@/lib/pro-picks';
import {joinRankedStaticFiles, rankedStaticDir} from '@/lib/ranked-static.mjs';
import {countBanMatches, countRankedMatches, heroTrendRules, proTrendRules, rankedInventoryAt, rankHeroes, type HeroTrend, type RankedHero, type RankedMatch, type RankedSnapshot} from '@/lib/ranked';

const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const count = new Intl.NumberFormat('en-US');
const {winRateWeight, pickRateWeight, banRateWeight, winRatePriorGames} = heroTrendRules;
const windowTime = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short',
});
const cardsPerPage = 24;
const heroesPerPage = 10;
const snapshotRefreshInterval = 15 * 60 * 1000;
const draftedHeroes = Object.entries(draftHeroes).map(([id, hero]) => ({id: Number(id), ...hero}));
const trendSortOptions = [
  {id: 'score', label: 'Trending'},
  {id: 'winRate', label: 'Win %'},
  {id: 'presence', label: 'Pick rate'},
] as const;
type TrendMetric = typeof trendSortOptions[number]['id'];

/** game: an official match's tournament, tier and region (scrims have none). */
type ProHeroMatch = CompetitiveHistoryMatch & {patch: string; game?: ProGame};

type RankedStaticIndex = Omit<RankedSnapshot, 'matches' | 'bans'> & {files: string[]};
type RankedStaticPart = Pick<RankedSnapshot, 'matches'> & {bans: NonNullable<RankedSnapshot['bans']>};

/** The ranked snapshot, from the static files the build publishes (see lib/ranked-static.mjs). */
async function loadRankedSnapshot(signal: AbortSignal): Promise<RankedSnapshot> {
  const get = async <T,>(name: string) => {
    const response = await fetch(`/${rankedStaticDir}/${name}`, {signal});
    if (!response.ok) throw new Error('Ranked snapshot unavailable.');
    return response.json() as Promise<T>;
  };
  const index = await get<RankedStaticIndex>('index.json');
  const parts = await Promise.all(index.files.map(name => get<RankedStaticPart>(name)));
  return joinRankedStaticFiles(index, parts) as RankedSnapshot;
}
type PatchOption = {id: string; name: string};

/** A patch selection: any mix of patch ids, null for every patch, undefined for the default (the newest patch). */
type PatchSelection = string[] | null | undefined;

/** The patch filter: any mix of patches, by published update date. */
function PatchMultiSelect({patches, value, onChange}: {patches: PatchOption[]; value: string[] | null; onChange: (patches: string[] | null) => void}) {
  return <MultiSelect className="multi-select-wide ranked-patch-menu patch-filter" label="Filter by patch (published update date)" noun={['patch', 'patches']}
    selected={value} options={patches.map(option => ({id: option.id, label: option.name}))} onChange={onChange}/>;
}

/** The chosen patches that are on offer; the newest patch by default, or when none of the chosen ones are offered. */
function selectedPatch(patches: PatchOption[], selection: PatchSelection) {
  const latest = patches.find(option => option.id !== 'unknown')?.id;
  const fallback = latest ? [latest] : null;
  if (selection === undefined) return {latest, chosen: fallback};
  if (selection === null || !selection.length) return {latest, chosen: selection};
  const offered = selection.filter(id => patches.some(option => option.id === id));
  return {latest, chosen: offered.length ? offered : fallback};
}
/** A patch selection as the hero pages' ?patch= value: ids joined by commas, '' for every patch. */
const patchParam = (chosen: string[] | null) => chosen?.join(',') ?? '';
/** The ?patch= value back to a selection: '' is every patch, a missing value the default. */
export function readPatchParam(value: string | undefined): PatchSelection {
  return value === undefined ? undefined : value === '' ? null : value.split(',');
}
const inPatches = (chosen: string[] | null, patch: string) => !chosen || chosen.includes(patch);

function BuildFeed({matches}: {matches: RankedMatch[]}) {
  if (!matches.length) return <div className="ranked-empty"><strong>No matching games</strong><p>Try a different patch or filter.</p></div>;

  return <div className="ranked-game-list match-card-list">
    {matches.map(match => <MatchCard key={match.id}
      matchId={match.matchId}
      hero={match.hero} player={match.player} accountId={match.accountId} won={match.won} mvp={match.mvp}
      playedAt={match.playedAt} duration={match.build.duration} kda={match.kda} netWorth={match.netWorth}
      heroDamage={match.heroDamage} objectiveDamage={match.objectiveDamage ?? null} healing={match.healing ?? null}
      topObjectiveDamage={match.topObjectiveDamage ?? null} leadingStats={match.leadingStats} items={rankedInventoryAt(match)}
      detailSource={{kind: 'ranked', match}}
      details={{kind: 'ranked', skills: match.build.skills}}/>)}
  </div>;
}

/** Wheel scrolling inside the element eases toward where the wheel points instead of jumping a notch at a time.
    The scrollbar, keys and touch keep the browser's own scrolling; with reduced motion the wheel does too. */
function useSmoothWheel<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // position is kept as a fraction, since scrollTop rounds and small steps would never arrive.
    let position = 0, target = 0, frame = 0, last = 0;
    const step = (now: number) => {
      target = Math.min(target, element.scrollHeight - element.clientHeight);
      // About a fifth of the way there each 60Hz frame, the same pace at any refresh rate.
      position += (target - position) * (1 - Math.pow(0.78, (now - last) / (1000 / 60)));
      last = now;
      if (Math.abs(target - position) < 0.5) { element.scrollTop = target; frame = 0; return; }
      element.scrollTop = position;
      frame = requestAnimationFrame(step);
    };
    const wheel = (event: WheelEvent) => {
      const max = element.scrollHeight - element.clientHeight;
      if (event.ctrlKey || max <= 0 || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      if (!frame) { position = target = element.scrollTop; last = performance.now(); frame = requestAnimationFrame(step); }
      const lines = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? element.clientHeight : 1;
      target = Math.max(0, Math.min(max, target + event.deltaY * lines));
    };
    element.addEventListener('wheel', wheel, {passive: false});
    return () => { element.removeEventListener('wheel', wheel); cancelAnimationFrame(frame); };
  }, []);
  return ref;
}

function HeroTrends({trends, rows, patch, matchTotal, onGrow, onShrink}: {
  trends: HeroTrend[];
  /** How many rows tall the list is; every hero is in it, and it scrolls past that height. */
  rows: number;
  patch: string;
  matchTotal: number;
  onGrow: () => void;
  onShrink: () => void;
}) {
  const visible = Math.min(rows, trends.length);
  const more = Math.min(heroesPerPage, trends.length - visible);
  const grown = visible > heroesPerPage;
  const list = useSmoothWheel<HTMLOListElement>();
  const [sort, setSort] = useState<{metric: TrendMetric; ascending: boolean}>({metric: 'score', ascending: false});
  const sorted = sort.metric === 'score' ? trends : [...trends].sort((a, b) =>
    (a[sort.metric] - b[sort.metric]) * (sort.ascending ? 1 : -1));
  const sortBy = (metric: TrendMetric) => setSort(current => ({
    metric, ascending: current.metric === metric && !current.ascending,
  }));

  return <aside className="ranked-trends" aria-labelledby="ranked-trends-title">
    <header>
      <div><h2 id="ranked-trends-title">Trending</h2><p>{count.format(matchTotal)} ranked {matchTotal === 1 ? 'match' : 'matches'}</p></div>
      <SelectMenu className="ranked-trend-sort" label="Sort hero trends" value={sort.metric}
        options={trendSortOptions.map(option => ({value: option.id, label: option.label}))}
        onChange={metric => setSort({metric, ascending: false})}/>
    </header>
    <div className="ranked-trend-columns">
      <span/>
      {trendSortOptions.filter(option => option.id !== 'score').reverse().map(({id, label}) => {
        const selected = sort.metric === id;
        const Direction = selected && sort.ascending ? ArrowUp : ArrowDown;
        return <button type="button" key={id} onClick={() => sortBy(id)} aria-controls="ranked-trend-list"
          aria-pressed={selected} title={`Sort by ${label}, ${selected && !sort.ascending ? 'low to high' : 'high to low'}`}>
          {label}<Direction size={12} aria-hidden="true"/>
        </button>;
      })}
    </div>
    <ol className="ranked-trend-list" id="ranked-trend-list" ref={list} style={{'--trend-rows': visible} as CSSProperties}>
      {sorted.map((trend, index) => <li key={trend.hero.id}>
        <a className="ranked-trend-row" href={`/heroes/${trend.hero.id}?patch=${encodeURIComponent(patch)}`}
          aria-label={`View ${trend.hero.name} ranked games, ${trend.games} appearances, ${percent.format(trend.presence)} pick rate, ${percent.format(trend.winRate)} win rate`}>
          <span className="ranked-trend-hero">
            <span className="ranked-trend-rank">{index + 1}</span>
            <img className="ranked-minimap-icon" src={heroMinimapIcon(trend.hero.id, trend.hero.image)}
              width={29} height={29} alt=""/>
            <span><strong>{trend.hero.name}</strong><small>{count.format(trend.games)} {trend.games === 1 ? 'match' : 'matches'}</small></span>
          </span>
          <span className="ranked-trend-presence"><strong>{percent.format(trend.presence)}</strong><span aria-hidden="true"><i style={{width: percent.format(trend.presence)}}/></span></span>
          <span className="ranked-trend-win" style={{color: winRateColor(trend.winRate)}}>{percent.format(trend.winRate)}</span>
        </a>
      </li>)}
    </ol>
    {/* Bare arrows centred under the list: down makes the box taller by up to ten rows (gone once every hero fits);
        up, there once the box has grown, makes it ten rows shorter, down to the starting ten. */}
    {(more > 0 || grown) && <div className="ranked-trend-resize">
      {grown && <button type="button" className="ranked-trend-more" aria-controls="ranked-trend-list" onClick={onShrink}
        aria-label="Show fewer heroes" title="Show fewer heroes">
        <ChevronUp size={22} aria-hidden="true"/>
      </button>}
      {more > 0 && <button type="button" className="ranked-trend-more" aria-controls="ranked-trend-list" onClick={onGrow}
        aria-label={`Show ${more} more ${more === 1 ? 'hero' : 'heroes'}`} title={`Show ${more} more ${more === 1 ? 'hero' : 'heroes'}`}>
        <ChevronDown size={22} aria-hidden="true"/>
      </button>}
    </div>}
    <details className="ranked-trend-method">
      <summary>How it’s ranked</summary>
      <p>Trending is {winRateWeight}% win rate, {pickRateWeight}% pick rate (weighted toward the newest matches)
        and {banRateWeight}% ban rate, each compared with the average hero. Win rate is scored as if each hero had
        {' '}{winRatePriorGames} extra games at the average win rate, so a strong record over many games beats a hot streak.
        Without enough ban data, pick rate takes ban rate’s share. Pick rate is the share of tracked matches a hero was in.</p>
    </details>
  </aside>;
}

function HeroPlayers({matches, heroId, matchType}: {
  matches: {accountId: number; player: string; won: boolean | null}[];
  heroId: number;
  matchType: 'ranked' | 'pro';
}) {
  const counts = new Map<number, {name: string; games: number; scored: number; wins: number}>();
  for (const {accountId, player, won} of matches) {
    const account = primaryAccount(accountId);
    const row = counts.get(account) ?? {name: primaryPlayerName(accountId, player), games: 0, scored: 0, wins: 0};
    row.games++;
    if (won !== null) row.scored++;
    if (won === true) row.wins++;
    counts.set(account, row);
  }
  const players = [...counts].sort(([, a], [, b]) => b.games - a.games || a.name.localeCompare(b.name)).slice(0, 10);

  return <aside className="hero-player-ranking profile-panel" aria-labelledby="hero-player-ranking-title">
    <h2 id="hero-player-ranking-title">Most-played leaderboard</h2>
    {players.length ? <table aria-label="Players ranked by games on this hero">
      <thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">Games</th><th scope="col">Win rate</th></tr></thead>
      <tbody>{players.map(([accountId, {name, games, wins, scored}], index) => <tr key={accountId}>
        <td>{index + 1}</td><th scope="row">
          <a className="player-profile-link" href={`/players/${accountId}?hero=${heroId}&type=${matchType}`}>{name}</a>
        </th>
        <td>{games}</td><td>{scored > 0 ? percent.format(wins / scored) : '—'}</td>
      </tr>)}</tbody>
    </table> : <p className="team-ranking-note">No tracked games for this selection.</p>}
  </aside>;
}

type RankedView = 'games' | 'trends' | 'tiers';

/* The match list's arrows, as under Trending: down shows the next page of cards (gone once all are shown), up, once
   the list has grown, takes a page back off, down to the first. */
function MatchListArrows({total, limit, onChange}: {total: number; limit: number; onChange: (limit: number) => void}) {
  const more = Math.min(cardsPerPage, total - limit);
  const grown = limit > cardsPerPage && total > cardsPerPage;
  if (more <= 0 && !grown) return null;
  return <div className="ranked-trend-resize ranked-match-resize">
    {grown && <button type="button" className="ranked-trend-more" onClick={() => onChange(Math.max(cardsPerPage, Math.min(limit, total) - cardsPerPage))}
      aria-label="Show fewer matches" title="Show fewer matches">
      <ChevronUp size={22} aria-hidden="true"/>
    </button>}
    {more > 0 && <button type="button" className="ranked-trend-more" onClick={() => onChange(limit + cardsPerPage)}
      aria-label={`Show ${more} more ${more === 1 ? 'match' : 'matches'}`} title={`Show ${more} more ${more === 1 ? 'match' : 'matches'}`}>
      <ChevronDown size={22} aria-hidden="true"/>
    </button>}
  </div>;
}

function RankedFeed({snapshot, hero, patchSelection, onPatchChange, matchTypeFilter, initialView = 'games'}: {
  snapshot: RankedSnapshot;
  /** The view to open on: ?view=tiers opens the tier list (the home page's Ranked meta box links there). */
  initialView?: RankedView;
  hero?: RankedHero;
  patchSelection: PatchSelection;
  onPatchChange: (patches: string[] | null) => void;
  matchTypeFilter?: ReactNode;
}) {
  const {matches, patches, start, end, bans} = snapshot;
  const {latest, chosen} = selectedPatch(patches, patchSelection);
  const patch = patchParam(chosen);
  const [heroFilter, setHeroFilter] = useState('');
  // Regions: any mix (null is every region). A match's region is its tracked player's (their latest event's).
  const [regions, setRegions] = useState<string[] | null>(null);
  const [view, setView] = useState<RankedView>(initialView);
  const [limit, setLimit] = useState(cardsPerPage);
  const [trendLimit, setTrendLimit] = useState(heroesPerPage);
  // The snapshot holds tens of thousands of matches, so everything derived from them is cached: a render for
  // opening a menu or showing more cards must not re-scan them.
  const chosenKey = String(chosen);
  const patchMatches = useMemo(() => chosen ? matches.filter(match => chosen.includes(match.patch)) : matches,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matches, chosenKey]);
  const matchCount = useMemo(() => countRankedMatches(patchMatches), [patchMatches]);
  const heroes = useMemo(() => [...new Map(matches.map(match => [match.hero.id, match.hero])).values()]
    .sort((a, b) => a.name.localeCompare(b.name)), [matches]);
  const trends = useMemo(() => rankHeroes(patchMatches, bans), [patchMatches, bans]);
  const banMatchCount = useMemo(() => countBanMatches(patchMatches, bans), [patchMatches, bans]);
  const regionOf = useMemo(() => new Map(snapshot.roster.map(player => [player.id, player.region ?? ''])), [snapshot.roster]);
  // One pass groups the patch's matches by region; the counts and the filtered list both come from it.
  const byRegion = useMemo(() => {
    const groups = new Map<string, typeof patchMatches>();
    for (const match of patchMatches) {
      const region = regionOf.get(match.accountId) ?? '';
      const group = groups.get(region);
      if (group) group.push(match); else groups.set(region, [match]);
    }
    return groups;
  }, [patchMatches, regionOf]);
  const regionCounts = useMemo(() => new Map(regionOptions.map(option =>
    [option.id, countRankedMatches(byRegion.get(option.id) ?? [])])), [byRegion]);
  // The region filter applies to every view: the matches, their hero stats and the tier list.
  const regionKey = String(regions);
  const regionMatches = useMemo(() => regions ? patchMatches.filter(match => regions.includes(regionOf.get(match.accountId) ?? '')) : patchMatches,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [patchMatches, regionOf, regionKey]);
  const regionTrends = useMemo(() => regions ? rankHeroes(regionMatches, bans) : trends,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [regionMatches, bans, trends, regionKey]);
  const regionMatchCount = useMemo(() => regions ? countRankedMatches(regionMatches) : matchCount,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [regionMatches, matchCount, regionKey]);
  const regionBanMatchCount = useMemo(() => regions ? countBanMatches(regionMatches, bans) : banMatchCount,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [regionMatches, bans, banMatchCount, regionKey]);
  const regionSelect = <MultiSelect label="Filter matches by player region" noun={['region', 'regions']} selected={regions}
    options={regionOptions.map(option => ({...option, count: regionCounts.get(option.id) ?? 0}))}
    onChange={value => {setRegions(value); setLimit(cardsPerPage);}}/>;
  const visibleMatches = useMemo(() => regionMatches.filter(match => hero
    ? match.hero.id === hero.id
    : (!heroFilter || match.hero.id === Number(heroFilter))), [regionMatches, hero, heroFilter]);

  const changePatches = (value: string[] | null) => {
    onPatchChange(value);
    setLimit(cardsPerPage);
    setTrendLimit(heroesPerPage);
  };
  const defaultPatches = latest ? [latest] : null;
  const activeFilters = Number(String(chosen) !== String(defaultPatches)) + Number(Boolean(heroFilter)) + Number(regions !== null);
  // The tier list takes the matches page's filters except Hero (a tier list of one hero says nothing).
  const tierFilterCount = Number(String(chosen) !== String(defaultPatches)) + Number(regions !== null);
  const tierFilters = <FilterMenu active={tierFilterCount}>
    <FilterMenuRow label="Patch"><PatchMultiSelect patches={patches} value={chosen} onChange={changePatches}/></FilterMenuRow>
    <FilterMenuRow label="Region">{regionSelect}</FilterMenuRow>
    <button type="button" className="draft-clear filter-menu-clear" disabled={!tierFilterCount}
      onClick={() => {setRegions(null); changePatches(defaultPatches);}}>
      <X size={14} aria-hidden="true"/>Reset filters
    </button>
  </FilterMenu>;

  return <section className="ranked-workspace" data-ranked-view={view}>
    {!hero && <>
      <h1 className="sr-only">Ranked matches</h1>
      <nav className="profile-filters section-tabs" aria-label="Ranked views">
        <button type="button" aria-pressed={view === 'games'} onClick={() => setView('games')}>Ranked matches</button>
        <button type="button" className="ranked-mobile-view" aria-pressed={view === 'trends'} onClick={() => setView('trends')}>Hero trends</button>
        <button type="button" aria-pressed={view === 'tiers'} onClick={() => setView('tiers')}>Hero tier list</button>
      </nav>
    </>}

    {chosen?.length === 1 && chosen[0] === latest && <PatchNotice matchCount={matchCount}/>}

    {!hero && view === 'tiers' && <HeroTierList trends={regionTrends} heroes={[...draftedHeroes, ...heroes]}
      patch={patch} patchSelect={tierFilters} matchTotal={regionMatchCount} banMatchTotal={regionBanMatchCount}/>}
    <div className={`ranked-columns ${hero ? 'hero-view' : ''}`} hidden={view === 'tiers'}>
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          {hero
            ? <h1 id="ranked-feed-title" className="ranked-hero-title" title={`Imported matches · ${windowTime.formatRange(new Date(start), new Date(end))}`}>
              <img className="ranked-portrait ranked-hero-icon" src={heroMinimapIcon(hero.id, hero.image)} alt=""/>{hero.name} matches
            </h1>
            : <h2 id="ranked-feed-title">Match results</h2>}
          {/* A hero page: the Filters menu, then the Ranked/Pro switch at the far right, laid out as on the Pro tab
              (ProHeroFeed) so switching tabs doesn't move either. */}
          {hero && <FilterMenu active={activeFilters}>
            <FilterMenuRow label="Patch"><PatchMultiSelect patches={patches} value={chosen} onChange={changePatches}/></FilterMenuRow>
            <FilterMenuRow label="Region">{regionSelect}</FilterMenuRow>
            <button type="button" className="draft-clear filter-menu-clear" disabled={!activeFilters}
              onClick={() => {setRegions(null); changePatches(defaultPatches);}}>
              <X size={14} aria-hidden="true"/>Reset filters
            </button>
          </FilterMenu>}
          {hero && matchTypeFilter}
          {!hero && <FilterMenu active={activeFilters}>
            <FilterMenuRow label="Hero">
              <SelectMenu className="multi-select-wide hero-select-menu" label="Filter matches by hero" value={heroFilter}
                options={[{value: '', label: 'All heroes'}, ...[...heroes].sort((a, b) => a.name.localeCompare(b.name))
                  .map(entry => ({value: String(entry.id), label: entry.name, icon: heroMinimapIcon(entry.id, entry.image)}))]}
                onChange={value => {setHeroFilter(value); setLimit(cardsPerPage);}}/>
            </FilterMenuRow>
            <FilterMenuRow label="Patch"><PatchMultiSelect patches={patches} value={chosen} onChange={changePatches}/></FilterMenuRow>
            <FilterMenuRow label="Region">{regionSelect}</FilterMenuRow>
            <button type="button" className="draft-clear filter-menu-clear" disabled={!activeFilters}
              onClick={() => {setHeroFilter(''); setRegions(null); changePatches(defaultPatches);}}>
              <X size={14} aria-hidden="true"/>Reset filters
            </button>
          </FilterMenu>}
        </header>
        <BuildFeed matches={visibleMatches.slice(0, limit)}/>
        <MatchListArrows total={visibleMatches.length} limit={limit} onChange={setLimit}/>
      </section>
      {hero ? <div className="hero-side">
        <HeroStats hero={hero} trends={regionTrends} matches={regionMatches}/>
        <HeroPlayers matches={visibleMatches} heroId={hero.id} matchType="ranked"/>
      </div> : <HeroTrends trends={regionTrends}
        rows={trendLimit} patch={patch} matchTotal={regionMatchCount}
        onGrow={() => setTrendLimit(current => current + heroesPerPage)}
        onShrink={() => setTrendLimit(current => Math.max(heroesPerPage, Math.min(current, regionTrends.length) - heroesPerPage))}/>}
    </div>
  </section>;
}

/** The Pro tab of a hero page: the same layout and stat panels as the ranked view, fed by official matches and
    scrimmages, with one row of filters: patch, match type, and Draft Stats' region, tier, tournament and team,
    each taking any mix of choices. Region, tier and tournament only narrow official matches (scrims have none). */
function ProHeroFeed({hero, matches, sample, rankedPatches, patchSelection, onPatchChange, filter, onFilterChange, matchTypeFilter}: {
  hero: RankedHero;
  matches: ProHeroMatch[];
  /** Every hero's pro picks, for the tier and pick-rate panels; null while it loads. */
  sample: ProPickSample | null;
  rankedPatches: PatchOption[];
  patchSelection: PatchSelection;
  onPatchChange: (patches: string[] | null) => void;
  filter: ProFilter;
  onFilterChange: (filter: ProFilter) => void;
  matchTypeFilter: ReactNode;
}) {
  const [limit, setLimit] = useState(cardsPerPage);
  // The ranked tab's patches plus any that only have pro matches, newest first.
  const patches = [...new Map([...rankedPatches, ...sample?.patches ?? []].map(option => [option.id, option])).values()]
    .sort((a, b) => Number(a.id === 'unknown') - Number(b.id === 'unknown') || b.id.localeCompare(a.id));
  const {latest, chosen} = selectedPatch(patches, patchSelection);
  const defaultPatches = latest ? [latest] : null;
  const inPatch = matches.filter(match => inPatches(chosen, match.patch));

  // Each filter's choices and game counts come from the hero's matches under the filters before it, so a list only
  // offers what's there. Tournaments and teams the earlier filters have since ruled out are dropped from the choice.
  const games = (list: ProHeroMatch[]) => new Set(list.map(match => match.matchId)).size;
  const countBy = (list: ProHeroMatch[], key: (match: ProHeroMatch) => string) => {
    const groups = new Map<string, ProHeroMatch[]>();
    for (const match of list) groups.set(key(match), [...groups.get(key(match)) ?? [], match]);
    return new Map([...groups].map(([id, entries]) => [id, games(entries)]));
  };
  const official = (match: ProHeroMatch) => match.kind === 'pro' && match.game ? match.game : undefined;
  const byKind = inPatch.filter(match => !filter.kinds || filter.kinds.includes(match.kind));
  const officials = byKind.filter(official);
  const byRegion = byKind.filter(match => match.kind === 'scrim' || !filter.regions || filter.regions.includes(official(match)?.region ?? '\0'));
  const byTier = byRegion.filter(match => match.kind === 'scrim' || !filter.tiers || filter.tiers.includes(official(match)?.tier ?? '\0'));
  const eventCounts = countBy(byTier.filter(official), match => match.game!.event);
  const kept = (selected: string[] | null, ids: string[]) => {
    if (!selected?.length) return selected;
    const still = selected.filter(id => ids.includes(id));
    return still.length ? still : null;
  };
  const events = kept(filter.events, [...eventCounts.keys()]);
  const byEvent = byTier.filter(match => match.kind === 'scrim' || !events || events.includes(official(match)?.event ?? '\0'));
  const teamCounts = countBy(byEvent, match => match.team);
  const teamIds = [...teamCounts.keys()].sort((a, b) => a.localeCompare(b));
  const shown: ProFilter = {...filter, events, teams: kept(filter.teams, teamIds)};

  const visibleMatches = inPatch.filter(match => inProFilter(match.kind, match.game, match.team, shown));
  // The Tier panel follows the Pro meta tier list (lib/pro-meta.ts metaSummary): official games in the chosen patches,
  // regions and tournament tiers (the filters that page has), with their bans, scored by the pro rules.
  const tierList = (() => {
    if (!sample) return null;
    const roster = sample.roster ?? [];
    const named = new Set(roster.map(entry => entry.id));
    const metaFilter = {...noProFilter, regions: shown.regions, tiers: shown.tiers};
    const official = sample.picks.filter(pick => sample.games[pick.matchId] && pick.patch !== 'unknown' && named.has(pick.hero.id)
      && inPatches(chosen, pick.patch) && inProFilter('pro', sample.games[pick.matchId], pick.team, metaFilter));
    return {trends: rankHeroes(official, sample.bans ?? {}, proTrendRules, roster), roster, rules: proTrendRules};
  })();
  const picks = sample && sample.picks.filter(pick => inPatches(chosen, pick.patch)
    && inProFilter(sample.games[pick.matchId] ? 'pro' : 'scrim', sample.games[pick.matchId], pick.team, shown));
  const kindCounts = countBy(inPatch, match => match.kind);
  const regionCounts = countBy(officials, match => match.game!.region);
  const tierCounts = Object.fromEntries(countBy(byRegion.filter(official), match => match.game!.tier));
  const change = (next: Partial<ProFilter>) => {onFilterChange({...shown, ...next}); setLimit(cardsPerPage);};
  const tournamentOnly = Boolean(shown.regions || shown.tiers || shown.events);
  // Region, tier and tournament only narrow official matches, so they're hidden while only scrims are chosen.
  const officialFilters = !shown.kinds || shown.kinds.includes('pro');
  // Filters that differ from the default view: officials only, the newest patch.
  const activeFilters = (Object.keys(shown) as (keyof ProFilter)[]).filter(key => String(shown[key]) !== String(defaultProFilter[key])).length
    + Number(String(chosen) !== String(defaultPatches));

  return <section className="ranked-workspace">
    <div className="ranked-columns hero-view">
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          <h1 id="ranked-feed-title" className="ranked-hero-title">
            <img className="ranked-portrait ranked-hero-icon" src={heroMinimapIcon(hero.id, hero.image)} alt=""/>{hero.name} matches
          </h1>
          <FilterMenu active={activeFilters}>
            <FilterMenuRow label="Patch">
              <PatchMultiSelect patches={patches} value={chosen} onChange={value => {onPatchChange(value); setLimit(cardsPerPage);}}/>
            </FilterMenuRow>
            <FilterMenuRow label="Match type">
              <MultiSelect label="Filter by officials and scrims" noun={['match type', 'match types']} selected={shown.kinds}
                summary={!shown.kinds ? 'Officials & scrims' : undefined}
                options={kindOptions.map(option => ({...option, count: kindCounts.get(option.id) ?? 0}))}
                onChange={kinds => change({kinds: kinds as MatchKind[] | null})}/>
            </FilterMenuRow>
            {officialFilters && <>
              <FilterMenuRow label="Region">
                <MultiSelect label="Filter official matches by region" noun={['region', 'regions']} selected={shown.regions}
                  options={regionOptions.map(option => ({...option, count: regionCounts.get(option.id) ?? 0}))}
                  onChange={regions => change({regions})}/>
              </FilterMenuRow>
              <FilterMenuRow label="Tier">
                <TierMultiSelect label="Filter official matches by tournament tier" selected={shown.tiers} counts={tierCounts}
                  onChange={tiers => change({tiers})}/>
              </FilterMenuRow>
              <FilterMenuRow label="Tournament">
                <MultiSelect className="multi-select-wide compact-filter" label="Filter official matches by tournament" noun={['tournament', 'tournaments']}
                  selected={shown.events} options={[...eventCounts].map(([id, count]) => ({id, label: id, count}))}
                  onChange={events => change({events})}/>
              </FilterMenuRow>
            </>}
            <FilterMenuRow label="Team">
              <MultiSelect className="multi-select-wide" label="Filter pro matches by team" noun={['team', 'teams']} selected={shown.teams}
                options={teamIds.map(id => ({id, label: id, count: teamCounts.get(id)}))} onChange={teams => change({teams})}/>
            </FilterMenuRow>
            <button type="button" className="draft-clear filter-menu-clear" disabled={!activeFilters}
              onClick={() => {change(defaultProFilter); onPatchChange(defaultPatches);}}>
              <X size={14} aria-hidden="true"/>Reset filters
            </button>
          </FilterMenu>
          {matchTypeFilter}
        </header>
        {tournamentOnly && officialFilters && (!shown.kinds || shown.kinds.includes('scrim')) &&
          <p className="hero-pro-filter-note">Region, tier and tournament filters apply to official matches. Scrims have none.</p>}
        {visibleMatches.length > 0
          ? <div className="ranked-game-list match-card-list">
            {visibleMatches.slice(0, limit).map(match => <CompetitiveMatchCard key={match.id} game={match}/>)}
          </div>
          : <div className="ranked-empty"><strong>No matching games</strong><p>Try a different patch or filter.</p></div>}
        <MatchListArrows total={visibleMatches.length} limit={limit} onChange={setLimit}/>
      </section>
      <div className="hero-side">
        {picks && <HeroStats hero={hero} trends={rankHeroes(picks)} matches={picks} tierList={tierList ?? undefined}/>}
        <HeroPlayers matches={visibleMatches} heroId={hero.id} matchType="pro"/>
      </div>
    </div>
  </section>;
}

export default function TrackedBuilds({hero, proMatches = [], initialPatch, initialMatchType = 'ranked', initialProFilter = defaultProFilter,
  initialView}: {
  hero?: RankedHero;
  initialView?: RankedView;
  proMatches?: ProHeroMatch[];
  initialPatch?: string;
  initialMatchType?: 'ranked' | 'pro';
  /** The Pro tab's tournament filters from the page address (Draft Stats links set them). */
  initialProFilter?: ProFilter;
}) {
  const [matchType, setMatchType] = useState<'ranked' | 'pro'>(initialMatchType);
  const [patch, setPatch] = useState<PatchSelection>(() => readPatchParam(initialPatch));
  const [proFilter, setProFilter] = useState(initialProFilter);
  const [snapshot, setSnapshot] = useState<RankedSnapshot | null>(null);
  const [proSample, setProSample] = useState<ProPickSample | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;

    function refresh() {
      loadRankedSnapshot(controller.signal).then(data => {
        if (controller.signal.aborted) return;
        setSnapshot(data);
        setError(false);
      }).catch(() => {
        if (!controller.signal.aborted) setError(true);
      }).finally(() => {
        if (!hero && !controller.signal.aborted) refreshTimer = setTimeout(refresh, snapshotRefreshInterval);
      });
    }

    refresh();
    return () => {
      controller.abort();
      clearTimeout(refreshTimer);
    };
  }, [attempt, hero]);

  // Every hero's pro picks are only needed on the Pro tab, so they load the first time it opens.
  const needsProSample = Boolean(hero) && matchType === 'pro' && !proSample;
  useEffect(() => {
    if (!needsProSample) return;
    const controller = new AbortController();
    fetch('/api/pro-picks', {signal: controller.signal})
      .then(response => response.ok ? response.json() as Promise<ProPickSample> : Promise.reject(new Error('Pro picks unavailable.')))
      .then(setProSample)
      .catch(() => {});
    return () => controller.abort();
  }, [needsProSample]);

  const matchTypeFilter = hero && <div className="profile-filters match-type-switch" role="group" aria-label="Match type">
    <button type="button" aria-pressed={matchType === 'ranked'} onClick={() => setMatchType('ranked')}>Ranked</button>
    <button type="button" aria-pressed={matchType === 'pro'} onClick={() => setMatchType('pro')}>Pro</button>
  </div>;
  if (hero && matchType === 'pro') {
    return <ProHeroFeed hero={hero} matches={proMatches} sample={proSample} rankedPatches={snapshot?.patches ?? []}
      patchSelection={patch} onPatchChange={setPatch} filter={proFilter} onFilterChange={setProFilter} matchTypeFilter={matchTypeFilter}/>;
  }
  if (snapshot) return <RankedFeed snapshot={snapshot} hero={hero} patchSelection={patch} onPatchChange={setPatch} matchTypeFilter={matchTypeFilter}
    initialView={initialView}/>;
  return <section className="ranked-empty" role="status">
    {matchTypeFilter}
    <strong>{error ? 'Could not load the ranked snapshot.' : 'Loading ranked matches…'}</strong>
    {error && <button type="button" className="secondary ranked-more-button" onClick={() => {setError(false); setAttempt(current => current + 1);}}>Retry</button>}
  </section>;
}
