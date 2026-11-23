'use client';

import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ArrowLeft, ChevronDown, TrendingUp} from 'lucide-react';
import MatchCard from './MatchCard';
import NameFilter from './NameFilter';
import {heroMinimapIcon} from '@/lib/hero-portraits';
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

function HeroTrends({trends, limit, onOpen, onShowMore}: {
  trends: HeroTrend[];
  limit: number;
  onOpen: (hero: RankedHero) => void;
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
        <button type="button" className="ranked-trend-row" onClick={() => onOpen(trend.hero)}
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
        </button>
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

function RankedFeed({snapshot, hero}: {snapshot: RankedSnapshot; hero?: RankedHero}) {
  const {roster, matches, patches, start, end} = snapshot;
  const [patch, setPatch] = useState('');
  const [player, setPlayer] = useState('');
  const [heroFilter, setHeroFilter] = useState('');
  const [viewedHero, setViewedHero] = useState<RankedHero | null>(null);
  const selectedHero = hero ?? viewedHero;
  const [mobilePanel, setMobilePanel] = useState<'games' | 'trends'>('games');
  const [limit, setLimit] = useState(cardsPerPage);
  const [trendLimit, setTrendLimit] = useState(heroesPerPage);
  const headline = useRef<HTMLHeadingElement>(null);
  const feedScroll = useRef<number | null>(null);
  const patchMatches = patch ? matches.filter(match => match.patch === patch) : matches;
  const heroes = [...new Map(matches.map(match => [match.hero.id, match.hero])).values()]
    .sort((a, b) => a.name.localeCompare(b.name));
  const trends = rankHeroes(patchMatches, end);
  const selectedTrend = selectedHero ? trends.find(trend => trend.hero.id === selectedHero.id) : undefined;
  const visibleMatches = patchMatches.filter(match => selectedHero
    ? match.hero.id === selectedHero.id
    : (!player || match.accountId === Number(player)) && (!heroFilter || match.hero.id === Number(heroFilter)));

  function openHero(hero: RankedHero) {
    feedScroll.current = window.scrollY;
    setViewedHero(hero);
  }

  useLayoutEffect(() => {
    if (feedScroll.current === null) return;
    headline.current?.focus({preventScroll: true});
    if (selectedHero) window.scrollTo(0, 0);
    else {
      window.scrollTo(0, feedScroll.current);
      feedScroll.current = null;
    }
  }, [selectedHero]);

  return <section className="ranked-workspace" data-mobile-panel={mobilePanel}>
    {hero
      ? <a className="ranked-back secondary" href="/ranked"><ArrowLeft size={16} aria-hidden="true"/>All tracked builds</a>
      : selectedHero && <button className="ranked-back secondary" type="button" onClick={() => setViewedHero(null)}><ArrowLeft size={16} aria-hidden="true"/>All tracked builds</button>}
    <header className={`ranked-heading ${selectedHero ? 'hero-heading' : ''}`}>
      <div className="ranked-heading-copy">
        {selectedHero && <img className="ranked-portrait" src={selectedHero.image} alt=""/>}
        <div>
          <h1 ref={headline} tabIndex={-1}>{selectedHero ? `${selectedHero.name} ranked builds` : 'Ranked matches'}</h1>
          <p>Imported matches · {windowTime.formatRange(new Date(start), new Date(end))}</p>
        </div>
      </div>
      <label className="ranked-patch"><span>Patch</span><span className="select">
        <select aria-label="Patch by published update date" value={patch} onChange={event => {
          setPatch(event.target.value);
          setLimit(cardsPerPage);
          setTrendLimit(heroesPerPage);
        }}>
          <option value="">All patches</option>
          {patches.map(option => <option value={option.id} key={option.id}>{option.name}</option>)}
        </select><ChevronDown size={15} aria-hidden="true"/>
      </span></label>
    </header>

    {selectedHero ? <dl className="ranked-hero-stats">
      <div><dt>Tracked games</dt><dd>{selectedTrend?.games ?? 0}</dd></div>
      <div><dt>Presence</dt><dd>{percent.format(selectedTrend?.presence ?? 0)}</dd></div>
      <div><dt>7-day presence</dt><dd>{optionalPercent(selectedTrend?.weeklyPresence)}</dd></div>
      <div><dt>Win rate</dt><dd>{selectedTrend ? percent.format(selectedTrend.winRate) : '—'}</dd></div>
      <div><dt>Trend score</dt><dd>{selectedTrend ? selectedTrend.score.toFixed(1) : '—'}</dd></div>
    </dl> : <nav className="ranked-mobile-tabs" aria-label="Ranked build views">
      <button type="button" aria-pressed={mobilePanel === 'games'} onClick={() => setMobilePanel('games')}>Ranked matches</button>
      <button type="button" aria-pressed={mobilePanel === 'trends'} onClick={() => setMobilePanel('trends')}>Hero trends</button>
    </nav>}

    <div className={`ranked-columns ${selectedHero ? 'hero-view' : ''}`}>
      <section className="ranked-feed" aria-labelledby="ranked-feed-title">
        <header className="ranked-feed-header">
          <div><h2 id="ranked-feed-title">Match results</h2><p>{visibleMatches.length} {visibleMatches.length === 1 ? 'appearance' : 'appearances'} · newest first</p></div>
          {!selectedHero && <div className="ranked-filters">
            <NameFilter label="Player" allLabel="All players" choices={roster} value={player}
              onChange={value => {setPlayer(value); setLimit(cardsPerPage);}}/>
            <NameFilter label="Hero" allLabel="All heroes" choices={heroes.map(entry => ({...entry, icon: heroMinimapIcon(entry.id, entry.image)}))} value={heroFilter}
              onChange={value => {setHeroFilter(value); setLimit(cardsPerPage);}}/>
          </div>}
        </header>
        <BuildFeed matches={visibleMatches.slice(0, limit)}/>
        {visibleMatches.length > limit && <button type="button" className="secondary ranked-more-button" onClick={() => setLimit(current => current + cardsPerPage)}>
          Show more matches · {visibleMatches.length - limit} remaining
        </button>}
      </section>
      {!selectedHero && <HeroTrends trends={trends} limit={trendLimit} onOpen={openHero}
        onShowMore={() => setTrendLimit(current => current + heroesPerPage)}/>}
    </div>
  </section>;
}

export default function TrackedBuilds({hero}: {hero?: RankedHero}) {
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

  if (snapshot) return <RankedFeed snapshot={snapshot} hero={hero}/>;
  return <section className="ranked-empty" role="status">
    <strong>{error ? 'Could not load the ranked snapshot.' : 'Loading ranked matches…'}</strong>
    {error && <button type="button" className="secondary ranked-more-button" onClick={() => {setError(false); setAttempt(current => current + 1);}}>Retry</button>}
  </section>;
}
