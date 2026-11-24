'use client';

import {useEffect, useState, type ReactNode} from 'react';
import {ArrowLeft, ChevronDown, TrendingUp} from 'lucide-react';
import type {CompetitiveHistoryMatch} from '@/lib/competitive-history';
import CompetitiveMatchCard from './CompetitiveMatchCard';
import MatchCard from './MatchCard';
import NameFilter from './NameFilter';
import PlayerNameLink from './PlayerNameLink';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import {rankedInventoryAt, rankHeroes, type HeroTrend, type RankedHero, type RankedMatch, type RankedSnapshot} from '@/lib/ranked';

const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const optionalPercent = (value: number | null | undefined) => value == null ? '—' : percent.format(value);
const windowTime = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short',
});
const cardsPerPage = 24;
const heroesPerPage = 10;

function BuildFeed({matches}: {matches: RankedMatch[]}) {
  if (!matches.length) return <div className="ranked-empty"><strong>No matching games</strong><p>Try a different patch or filter.</p></div>;

  return <div className="ranked-game-list match-card-list">
    {matches.map(match => <MatchCard key={match.id}
      matchId={match.matchId}
      hero={match.hero} player={match.player} accountId={match.accountId} won={match.won} mvp={match.mvp}
      playedAt={match.playedAt} duration={match.build.duration} kda={match.kda} netWorth={match.netWorth}
      heroDamage={match.heroDamage} objectiveDamage={match.objectiveDamage ?? null}
      topObjectiveDamage={match.topObjectiveDamage ?? null} leadingStats={match.leadingStats} items={rankedInventoryAt(match)}
      detailSource={{kind: 'ranked', match}}
      details={{kind: 'ranked', skills: match.build.skills}}/>)}
  </div>;
}

function HeroTrends({trends, limit, patch, onShowMore}: {
  trends: HeroTrend[];
  limit: number;
  patch: string;
  onShowMore: () => void;
}) {
  const remaining = Math.min(heroesPerPage, trends.length - limit);
  return <aside className="ranked-trends" aria-labelledby="ranked-trends-title">
    <header>
      <div className="ranked-section-icon" aria-hidden="true"><TrendingUp size={20}/></div>
      <div><h2 id="ranked-trends-title">Hero trends</h2><p>Ranked appearances by patch</p></div>
    </header>
    <div className="ranked-trend-columns" aria-hidden="true"><span>Hero</span><span>Presence</span><span title="7-day presence">7d pick</span><span>Win rate</span></div>
    <ol className="ranked-trend-list" id="ranked-trend-list">
      {trends.slice(0, limit).map((trend, index) => <li key={trend.hero.id}>
        <a className="ranked-trend-row" href={`/heroes/${trend.hero.id}${patch ? `?patch=${encodeURIComponent(patch)}` : ''}`}
          aria-label={`View ${trend.hero.name} ranked games, ${trend.games} appearances, ${percent.format(trend.presence)} presence, ${percent.format(trend.winRate)} win rate, ${trend.weeklyPresence === null ? 'no games in the 7-day window' : `${percent.format(trend.weeklyPresence)} 7-day presence`}`}>
          <span className="ranked-trend-hero">
            <span className="ranked-trend-rank">{index + 1}</span>
            <img className="ranked-minimap-icon" src={heroMinimapIcon(trend.hero.id, trend.hero.image)}
              width={29} height={29} alt=""/>
            <span><strong>{trend.hero.name}</strong><small>{trend.games} {trend.games === 1 ? 'game' : 'games'}</small></span>
          </span>
          <span className="ranked-trend-presence"><strong>{percent.format(trend.presence)}</strong><span aria-hidden="true"><i style={{width: percent.format(trend.presence)}}/></span></span>
          <span className="ranked-trend-weekly">{optionalPercent(trend.weeklyPresence)}</span>
          <span className="ranked-trend-win">{percent.format(trend.winRate)}</span>
        </a>
      </li>)}
    </ol>
    {remaining > 0 && <button type="button" className="secondary ranked-more-button"
      aria-controls="ranked-trend-list" onClick={onShowMore}>
      Show {remaining} more {remaining === 1 ? 'hero' : 'heroes'}
    </button>}
    <details className="ranked-trend-method">
      <summary>How it’s ranked</summary>
      <p>The trend score uses 60% overall presence, 20% win rate, and 20% presence in the seven days ending at the latest saved import. Pick counts are scaled to the most-played hero in each window. All three metrics follow the patch filter.</p>
    </details>
  </aside>;
}

function HeroPlayers({matches}: {matches: {accountId: number; player: string; won: boolean | null}[]}) {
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
        <td>{index + 1}</td><th scope="row"><PlayerNameLink accountId={accountId} name={name}/></th>
        <td>{games}</td><td>{scored > 0 ? percent.format(wins / scored) : '—'}</td>
      </tr>)}</tbody>
    </table> : <p className="team-ranking-note">No tracked games for this selection.</p>}
  </aside>;
}

function RankedFeed({snapshot, hero, patchSelection, onPatchChange, matchTypeFilter}: {
  snapshot: RankedSnapshot;
  hero?: RankedHero;
  patchSelection: string;
  onPatchChange: (patch: string) => void;
  matchTypeFilter?: ReactNode;
}) {
  const {roster, matches, patches, start, end} = snapshot;
  const patch = patches.some(option => option.id === patchSelection) ? patchSelection : '';
  const [player, setPlayer] = useState('');
  const [heroFilter, setHeroFilter] = useState('');
  const [mobilePanel, setMobilePanel] = useState<'games' | 'trends'>('games');
  const [limit, setLimit] = useState(cardsPerPage);
  const [trendLimit, setTrendLimit] = useState(heroesPerPage);
  const patchMatches = patch ? matches.filter(match => match.patch === patch) : matches;
  const heroes = [...new Map(matches.map(match => [match.hero.id, match.hero])).values()]
    .sort((a, b) => a.name.localeCompare(b.name));
  const trends = rankHeroes(patchMatches, end);
  const selectedTrend = hero ? trends.find(trend => trend.hero.id === hero.id) : undefined;
  const visibleMatches = patchMatches.filter(match => hero
    ? match.hero.id === hero.id
    : (!player || match.accountId === Number(player)) && (!heroFilter || match.hero.id === Number(heroFilter)));

  return <section className="ranked-workspace" data-mobile-panel={mobilePanel}>
    {hero && <a className="ranked-back secondary" href="/ranked"><ArrowLeft size={16} aria-hidden="true"/>All tracked builds</a>}
    <header className={`ranked-heading ${hero ? 'hero-heading' : ''}`}>
      <div className="ranked-heading-copy">
        {hero && <img className="ranked-portrait" src={hero.image} alt=""/>}
        <div>
          <h1>{hero ? `${hero.name} matches` : 'Ranked matches'}</h1>
          <p>Imported matches · {windowTime.formatRange(new Date(start), new Date(end))}</p>
        </div>
      </div>
      <label className="ranked-patch"><span>Patch</span><span className="select">
        <select aria-label="Patch by published update date" value={patch} onChange={event => {
          onPatchChange(event.target.value);
          setLimit(cardsPerPage);
          setTrendLimit(heroesPerPage);
        }}>
          <option value="">All patches</option>
          {patches.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
        </select><ChevronDown size={15} aria-hidden="true"/>
      </span></label>
    </header>

    {hero ? <dl className="ranked-hero-stats">
      <div><dt>Tracked games</dt><dd>{selectedTrend?.games ?? 0}</dd></div>
      <div><dt>Presence</dt><dd>{percent.format(selectedTrend?.presence ?? 0)}</dd></div>
      <div><dt>7-day presence</dt><dd>{optionalPercent(selectedTrend?.weeklyPresence)}</dd></div>
      <div><dt>Win rate</dt><dd>{selectedTrend ? percent.format(selectedTrend.winRate) : '—'}</dd></div>
      <div><dt>Trend score</dt><dd>{selectedTrend ? selectedTrend.score.toFixed(1) : '—'}</dd></div>
    </dl> : <nav className="ranked-mobile-tabs" aria-label="Ranked build views">
      <button type="button" aria-pressed={mobilePanel === 'games'} onClick={() => setMobilePanel('games')}>Ranked matches</button>
      <button type="button" aria-pressed={mobilePanel === 'trends'} onClick={() => setMobilePanel('trends')}>Hero trends</button>
    </nav>}

    <div className={`ranked-columns ${hero ? 'hero-view' : ''}`}>
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          <div><h2 id="ranked-feed-title">Match results</h2><p>{visibleMatches.length} {visibleMatches.length === 1 ? 'appearance' : 'appearances'} · newest first</p></div>
          {!hero && <div className="ranked-filters">
            <NameFilter label="Player" allLabel="All players" choices={roster} value={player}
              onChange={value => {setPlayer(value); setLimit(cardsPerPage);}}/>
            <NameFilter label="Hero" allLabel="All heroes" choices={heroes.map(entry => ({...entry, icon: heroMinimapIcon(entry.id, entry.image)}))} value={heroFilter}
              onChange={value => {setHeroFilter(value); setLimit(cardsPerPage);}}/>
          </div>}
          {matchTypeFilter}
        </header>
        <BuildFeed matches={visibleMatches.slice(0, limit)}/>
        {visibleMatches.length > limit && <button type="button" className="secondary ranked-more-button" onClick={() => setLimit(current => current + cardsPerPage)}>
          Show more matches · {visibleMatches.length - limit} remaining
        </button>}
      </section>
      {hero ? <HeroPlayers matches={visibleMatches}/> : <HeroTrends trends={trends} limit={trendLimit} patch={patch}
        onShowMore={() => setTrendLimit(current => current + heroesPerPage)}/>}
    </div>
  </section>;
}

function ProHeroFeed({hero, matches, matchTypeFilter}: {
  hero: RankedHero;
  matches: CompetitiveHistoryMatch[];
  matchTypeFilter: ReactNode;
}) {
  const [limit, setLimit] = useState(cardsPerPage);
  return <section className="ranked-workspace">
    <a className="ranked-back secondary" href="/ranked"><ArrowLeft size={16} aria-hidden="true"/>All tracked builds</a>
    <header className="ranked-heading hero-heading">
      <div className="ranked-heading-copy">
        <img className="ranked-portrait" src={hero.image} alt=""/>
        <div><h1>{hero.name} matches</h1><p>Official matches and scrimmages</p></div>
      </div>
    </header>
    <div className="ranked-columns hero-view">
    <section className="ranked-feed" aria-labelledby="hero-pro-results">
      <header className="ranked-feed-header">
        <div><h2 id="hero-pro-results">Match results</h2><p>{matches.length} {matches.length === 1 ? 'appearance' : 'appearances'} · newest first</p></div>
        {matchTypeFilter}
      </header>
      {matches.length > 0
        ? <div className="ranked-game-list match-card-list">
          {matches.slice(0, limit).map(match => <CompetitiveMatchCard key={match.id} game={match}/>)}
        </div>
        : <div className="ranked-empty"><strong>No pro matches in the archive yet</strong></div>}
      {matches.length > limit && <button type="button" className="secondary ranked-more-button"
        onClick={() => setLimit(current => current + cardsPerPage)}>Show more matches · {matches.length - limit} remaining</button>}
    </section>
    <HeroPlayers matches={matches}/>
    </div>
  </section>;
}

export default function TrackedBuilds({hero, proMatches = [], initialPatch = ''}: {
  hero?: RankedHero;
  proMatches?: CompetitiveHistoryMatch[];
  initialPatch?: string;
}) {
  const [matchType, setMatchType] = useState<'ranked' | 'pro'>('ranked');
  const [patch, setPatch] = useState(initialPatch);
  const [snapshot, setSnapshot] = useState<RankedSnapshot | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/ranked', {signal: controller.signal}).then(response => {
      if (!response.ok) throw new Error('Ranked snapshot unavailable.');
      return response.json() as Promise<RankedSnapshot>;
    }).then(setSnapshot).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [attempt]);

  const matchTypeFilter = hero && <div className="profile-filters" role="group" aria-label="Match type">
    <button type="button" aria-pressed={matchType === 'ranked'} onClick={() => setMatchType('ranked')}>Ranked</button>
    <button type="button" aria-pressed={matchType === 'pro'} onClick={() => setMatchType('pro')}>Pro</button>
  </div>;
  if (hero && matchType === 'pro') {
    return <ProHeroFeed hero={hero} matches={proMatches} matchTypeFilter={matchTypeFilter}/>;
  }
  if (snapshot) return <RankedFeed snapshot={snapshot} hero={hero} patchSelection={patch} onPatchChange={setPatch} matchTypeFilter={matchTypeFilter}/>;
  return <section className="ranked-empty" role="status">
    {matchTypeFilter}
    <strong>{error ? 'Could not load the ranked snapshot.' : 'Loading ranked matches…'}</strong>
    {error && <button type="button" className="secondary ranked-more-button" onClick={() => {setError(false); setAttempt(current => current + 1);}}>Retry</button>}
  </section>;
}
