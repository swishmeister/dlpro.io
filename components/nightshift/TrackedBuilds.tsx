'use client';

import PatchNotice from './PatchNotice';

import {useEffect, useState, type ReactNode} from 'react';
import {ArrowDown, ArrowUp, ChevronDown, TrendingUp} from 'lucide-react';
import type {CompetitiveHistoryMatch} from '@/lib/competitive-history';
import CompetitiveMatchCard from './CompetitiveMatchCard';
import HeroStats from './HeroStats';
import HeroTierList from './HeroTierList';
import MatchCard from './MatchCard';
import NameFilter from './NameFilter';
import draftHeroes from '@/lib/data/draft-heroes.json';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {winRateColor} from '@/lib/win-rate-color';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import type {ProPickSample} from '@/lib/pro-picks';
import {joinRankedStaticFiles, rankedStaticDir} from '@/lib/ranked-static.mjs';
import {countBanMatches, countRankedMatches, heroTrendRules, rankedInventoryAt, rankHeroes, type HeroTrend, type RankedHero, type RankedMatch, type RankedSnapshot} from '@/lib/ranked';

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

type ProHeroMatch = CompetitiveHistoryMatch & {patch: string};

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

function PatchSelect({patches, value, onChange}: {patches: PatchOption[]; value: string; onChange: (patch: string) => void}) {
  return <label className="ranked-patch"><span>Patch</span><span className="select">
    <select aria-label="Patch by published update date" value={value} onChange={event => onChange(event.target.value)}>
      <option value="">All patches</option>
      {patches.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
    </select><ChevronDown size={15} aria-hidden="true"/>
  </span></label>;
}

/** The chosen patch if it is on offer, otherwise the newest patch ('' means all patches). */
function selectedPatch(patches: PatchOption[], selection: string | undefined) {
  const latest = patches.find(option => option.id !== 'unknown')?.id;
  return {latest, patch: selection === '' || patches.some(option => option.id === selection) ? selection ?? '' : latest ?? ''};
}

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

function HeroTrends({trends, limit, patch, matchTotal, onShowMore}: {
  trends: HeroTrend[];
  limit: number;
  patch: string;
  matchTotal: number;
  onShowMore: () => void;
}) {
  const [sort, setSort] = useState<{metric: TrendMetric; ascending: boolean}>({metric: 'score', ascending: false});
  const sorted = sort.metric === 'score' ? trends : [...trends].sort((a, b) =>
    (a[sort.metric] - b[sort.metric]) * (sort.ascending ? 1 : -1));
  const remaining = Math.min(heroesPerPage, trends.length - limit);
  const sortBy = (metric: TrendMetric) => setSort(current => ({
    metric, ascending: current.metric === metric && !current.ascending,
  }));

  return <aside className="ranked-trends" aria-labelledby="ranked-trends-title">
    <header>
      <div className="ranked-section-icon" aria-hidden="true"><TrendingUp size={20}/></div>
      <div><h2 id="ranked-trends-title">Hero trends</h2><p>{count.format(matchTotal)} ranked {matchTotal === 1 ? 'match' : 'matches'}</p></div>
      <label className="select ranked-trend-sort">
        <select aria-label="Sort hero trends" value={sort.metric} onChange={event => {
          const option = trendSortOptions.find(option => option.id === event.target.value);
          if (option) setSort({metric: option.id, ascending: false});
        }}>
          {trendSortOptions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select><ChevronDown size={13} aria-hidden="true"/>
      </label>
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
    <ol className="ranked-trend-list" id="ranked-trend-list">
      {sorted.slice(0, limit).map((trend, index) => <li key={trend.hero.id}>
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
    {remaining > 0 && <button type="button" className="secondary ranked-more-button"
      aria-controls="ranked-trend-list" onClick={onShowMore}>
      Show {remaining} more {remaining === 1 ? 'hero' : 'heroes'}
    </button>}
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

function RankedFeed({snapshot, hero, patchSelection, onPatchChange, matchTypeFilter}: {
  snapshot: RankedSnapshot;
  hero?: RankedHero;
  patchSelection?: string;
  onPatchChange: (patch: string) => void;
  matchTypeFilter?: ReactNode;
}) {
  const {roster, matches, patches, start, end, bans} = snapshot;
  const {latest, patch} = selectedPatch(patches, patchSelection);
  const [player, setPlayer] = useState('');
  const [heroFilter, setHeroFilter] = useState('');
  const [view, setView] = useState<'games' | 'trends' | 'tiers'>('games');
  const [limit, setLimit] = useState(cardsPerPage);
  const [trendLimit, setTrendLimit] = useState(heroesPerPage);
  const patchMatches = patch ? matches.filter(match => match.patch === patch) : matches;
  const matchCount = countRankedMatches(patchMatches);
  const heroes = [...new Map(matches.map(match => [match.hero.id, match.hero])).values()]
    .sort((a, b) => a.name.localeCompare(b.name));
  const trends = rankHeroes(patchMatches, bans);
  const banMatchCount = countBanMatches(patchMatches, bans);
  const visibleMatches = patchMatches.filter(match => hero
    ? match.hero.id === hero.id
    : (!player || match.accountId === Number(player)) && (!heroFilter || match.hero.id === Number(heroFilter)));

  const patchSelect = <PatchSelect patches={patches} value={patch} onChange={value => {
    onPatchChange(value);
    setLimit(cardsPerPage);
    setTrendLimit(heroesPerPage);
  }}/>;

  return <section className="ranked-workspace" data-ranked-view={view}>
    {!hero && <>
      <h1 className="sr-only">Ranked matches</h1>
      <nav className="ranked-views" aria-label="Ranked views">
        <button type="button" aria-pressed={view === 'games'} onClick={() => setView('games')}>Ranked matches</button>
        <button type="button" className="ranked-mobile-view" aria-pressed={view === 'trends'} onClick={() => setView('trends')}>Hero trends</button>
        <button type="button" aria-pressed={view === 'tiers'} onClick={() => setView('tiers')}>Hero tier list</button>
      </nav>
    </>}

    {patch === latest && <PatchNotice matchCount={matchCount}/>}

    {!hero && view === 'tiers' && <HeroTierList trends={trends} heroes={[...draftedHeroes, ...heroes]}
      patch={patch} patchSelect={patchSelect} matchTotal={matchCount} banMatchTotal={banMatchCount}/>}
    <div className={`ranked-columns ${hero ? 'hero-view' : ''}`} hidden={view === 'tiers'}>
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          {hero
            ? <h1 id="ranked-feed-title" className="ranked-hero-title" title={`Imported matches · ${windowTime.formatRange(new Date(start), new Date(end))}`}>
              <img className="ranked-portrait" src={hero.image} alt=""/>{hero.name} matches
            </h1>
            : <h2 id="ranked-feed-title">Match results</h2>}
          {hero && <div className="ranked-filters">{patchSelect}</div>}
          {!hero && <div className="ranked-filters">
            <NameFilter label="Player" allLabel="All players" choices={roster} value={player}
              onChange={value => {setPlayer(value); setLimit(cardsPerPage);}}/>
            <NameFilter label="Hero" allLabel="All heroes" choices={heroes.map(entry => ({...entry, icon: heroMinimapIcon(entry.id, entry.image)}))} value={heroFilter}
              onChange={value => {setHeroFilter(value); setLimit(cardsPerPage);}}/>
            {patchSelect}
          </div>}
          {matchTypeFilter}
        </header>
        <BuildFeed matches={visibleMatches.slice(0, limit)}/>
        {visibleMatches.length > limit && <button type="button" className="secondary ranked-more-button" onClick={() => setLimit(current => current + cardsPerPage)}>
          Show more matches · {visibleMatches.length - limit} remaining
        </button>}
      </section>
      {hero ? <div className="hero-side">
        <HeroStats hero={hero} trends={trends} matches={patchMatches}/>
        <HeroPlayers matches={visibleMatches} heroId={hero.id} matchType="ranked"/>
      </div> : <HeroTrends trends={trends}
        limit={trendLimit} patch={patch} matchTotal={matchCount}
        onShowMore={() => setTrendLimit(current => current + heroesPerPage)}/>}
    </div>
  </section>;
}

/** The Pro tab of a hero page: the same layout, patch filter and stat panels as the ranked view,
    fed by official matches and scrimmages. */
function ProHeroFeed({hero, matches, sample, rankedPatches, patchSelection, onPatchChange, matchTypeFilter}: {
  hero: RankedHero;
  matches: ProHeroMatch[];
  /** Every hero's pro picks, for the tier and pick-rate panels; null while it loads. */
  sample: ProPickSample | null;
  rankedPatches: PatchOption[];
  patchSelection?: string;
  onPatchChange: (patch: string) => void;
  matchTypeFilter: ReactNode;
}) {
  const [limit, setLimit] = useState(cardsPerPage);
  // The ranked tab's patches plus any that only have pro matches, newest first.
  const patches = [...new Map([...rankedPatches, ...sample?.patches ?? []].map(option => [option.id, option])).values()]
    .sort((a, b) => Number(a.id === 'unknown') - Number(b.id === 'unknown') || b.id.localeCompare(a.id));
  const {patch} = selectedPatch(patches, patchSelection);
  const visibleMatches = patch ? matches.filter(match => match.patch === patch) : matches;
  const picks = sample && (patch ? sample.picks.filter(pick => pick.patch === patch) : sample.picks);

  return <section className="ranked-workspace">
    <div className="ranked-columns hero-view">
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          <h1 id="ranked-feed-title" className="ranked-hero-title">
            <img className="ranked-portrait" src={hero.image} alt=""/>{hero.name} matches
          </h1>
          <div className="ranked-filters">
            <PatchSelect patches={patches} value={patch} onChange={value => {onPatchChange(value); setLimit(cardsPerPage);}}/>
          </div>
          {matchTypeFilter}
        </header>
        {visibleMatches.length > 0
          ? <div className="ranked-game-list match-card-list">
            {visibleMatches.slice(0, limit).map(match => <CompetitiveMatchCard key={match.id} game={match}/>)}
          </div>
          : <div className="ranked-empty"><strong>No matching games</strong><p>Try a different patch or filter.</p></div>}
        {visibleMatches.length > limit && <button type="button" className="secondary ranked-more-button"
          onClick={() => setLimit(current => current + cardsPerPage)}>Show more matches · {visibleMatches.length - limit} remaining</button>}
      </section>
      <div className="hero-side">
        {picks && <HeroStats hero={hero} trends={rankHeroes(picks)} matches={picks}/>}
        <HeroPlayers matches={visibleMatches} heroId={hero.id} matchType="pro"/>
      </div>
    </div>
  </section>;
}

export default function TrackedBuilds({hero, proMatches = [], initialPatch}: {
  hero?: RankedHero;
  proMatches?: ProHeroMatch[];
  initialPatch?: string;
}) {
  const [matchType, setMatchType] = useState<'ranked' | 'pro'>('ranked');
  const [patch, setPatch] = useState(initialPatch);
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

  const matchTypeFilter = hero && <div className="profile-filters" role="group" aria-label="Match type">
    <button type="button" aria-pressed={matchType === 'ranked'} onClick={() => setMatchType('ranked')}>Ranked</button>
    <button type="button" aria-pressed={matchType === 'pro'} onClick={() => setMatchType('pro')}>Pro</button>
  </div>;
  if (hero && matchType === 'pro') {
    return <ProHeroFeed hero={hero} matches={proMatches} sample={proSample} rankedPatches={snapshot?.patches ?? []}
      patchSelection={patch} onPatchChange={setPatch} matchTypeFilter={matchTypeFilter}/>;
  }
  if (snapshot) return <RankedFeed snapshot={snapshot} hero={hero} patchSelection={patch} onPatchChange={setPatch} matchTypeFilter={matchTypeFilter}/>;
  return <section className="ranked-empty" role="status">
    {matchTypeFilter}
    <strong>{error ? 'Could not load the ranked snapshot.' : 'Loading ranked matches…'}</strong>
    {error && <button type="button" className="secondary ranked-more-button" onClick={() => {setError(false); setAttempt(current => current + 1);}}>Retry</button>}
  </section>;
}
