import {ArrowDown, ArrowUp, ChevronRight} from 'lucide-react';
import type {ReactNode} from 'react';
import {eventHref} from '@/lib/events';
import {homeLayout, type HomeBoxId, type HomeBoxSize, type HomeData, type HomeMeta, type HomeSeries} from '@/lib/home-boxes';
import {teamSlug} from '@/lib/team-brand';
import {EventTierBadge, RegionBadge} from './ArchiveBadges';
import {LiveSeriesLink, type LiveListing} from './LiveSeries';
import {TeamLogo} from './TeamIdentity';

const changelog = 'https://forums.playdeadlock.com/forums/changelog.10/';
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const shortDate = (seconds: number) => new Date(seconds * 1000).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});

function startsIn(seconds: number, now: number) {
  const minutes = Math.round((seconds - now) / 60);
  if (minutes <= 0) return 'Starting soon';
  if (minutes < 60) return `In ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `In ${hours} h` : `In ${Math.round(hours / 24)} days`;
}

function Box({title, icon, size, href, linkLabel, children}: {
  title: string; icon?: ReactNode; size: HomeBoxSize; href?: string; linkLabel?: string; children: ReactNode;
}) {
  return <section className="home-box" data-size={size} aria-label={title}>
    <header className="home-box-head">
      <h2>{icon}{title}</h2>
      {href && <a href={href} target="_self">{linkLabel ?? 'View all'}<ChevronRight size={15} aria-hidden="true"/></a>}
    </header>
    <div className="home-box-body">{children}</div>
  </section>;
}

const Empty = ({children}: {children: ReactNode}) => <p className="home-box-empty">{children}</p>;

/** Two teams facing off, large: used by the featured match and featured result. A Night Shift series
    being played opens its live series overview (live: its popup's data); anything else opens its event. */
function Matchup({entry, now, result, live}: {entry: HomeSeries; now: number; result?: boolean; live?: LiveListing | null}) {
  const {series, event} = entry;
  const middle = result || entry.live || series.wins[0] + series.wins[1] > 0
    ? <strong className="home-matchup-score">{series.wins[0]}<span>–</span>{series.wins[1]}</strong>
    : <strong className="home-matchup-vs">VS</strong>;
  const content = <>
    <span className="home-matchup-meta">
      {entry.live ? <span className="home-live">Live</span>
        : <span>{result ? shortDate(entry.time) : series.startsAt ? startsIn(series.startsAt, now) : shortDate(entry.time)}</span>}
      <EventTierBadge tier={event.tier}/>
    </span>
    <span className="home-matchup-teams">
      {series.teams.map((team, side) => <span key={side} className="home-matchup-team" data-side={side}
        data-won={result ? series.winner === side : undefined}>
        <TeamLogo team={team}/><b>{team}</b>
      </span>)}
      {middle}
    </span>
    <span className="home-matchup-event">{event.name} · {series.stage} · Bo{series.bestOf}</span>
  </>;
  return entry.live && live ? <LiveSeriesLink entry={live} className="home-matchup">{content}</LiveSeriesLink>
    : <a className="home-matchup" href={eventHref(event.title)} target="_self">{content}</a>;
}

function ResultRow({entry}: {entry: HomeSeries}) {
  const {series, event} = entry;
  return <li><a className="home-result" href={eventHref(event.title)} target="_self">
    {series.teams.map((team, side) => <span key={side} className="home-result-team" data-side={side} data-won={series.winner === side}>
      <TeamLogo team={team}/><b>{team}</b><strong>{series.wins[side]}</strong>
    </span>)}
    <small>{event.name} · {shortDate(entry.time)}</small>
  </a></li>;
}

function MetaList({meta, stat}: {meta: HomeMeta; stat: 'presence' | 'score'}) {
  return <>
    <p className="home-box-note">{meta.patch} · {meta.games.toLocaleString('en-US')} games</p>
    <ol className="home-meta">
      {meta.heroes.map((trend, index) => <li key={trend.hero.id}>
        <a href={`/heroes/${trend.hero.id}`} target="_self">
          <span className="home-meta-rank">{index + 1}</span>
          <img src={trend.hero.image} alt="" loading="lazy"/>
          <b>{trend.hero.name}</b>
          <span className="home-meta-stat"><small>{stat === 'presence' ? 'Pick' : 'Win'}</small>
            {percent(stat === 'presence' ? trend.presence : trend.winRate)}</span>
          <span className="home-meta-stat"><small>{stat === 'presence' ? 'Win' : 'Pick'}</small>
            {percent(stat === 'presence' ? trend.winRate : trend.presence)}</span>
        </a>
      </li>)}
    </ol>
  </>;
}

function renderBox(id: HomeBoxId, size: HomeBoxSize, data: HomeData, now: number, live?: LiveListing | null) {
  switch (id) {
    case 'featured-match': return <Box key={id} size={size} title={data.featuredMatch?.live ? 'Live now' : 'Featured match'}
      href="/pro/upcoming" linkLabel="Schedule">
      {data.featuredMatch ? <Matchup entry={data.featuredMatch} now={now} live={live}/> : <Empty>No matches are scheduled right now.</Empty>}
    </Box>;
    case 'featured-result': return <Box key={id} size={size} title="Featured result">
      {data.featuredResult ? <Matchup entry={data.featuredResult} now={now} result/> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'recent-results': return <Box key={id} size={size} title="Recent results" href="/pro">
      {data.recentResults.length ? <ol className="home-results">{data.recentResults.map(entry =>
        <ResultRow key={`${entry.event.slug}-${entry.series.id}`} entry={entry}/>)}</ol> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'team-rankings': return <Box key={id} size={size} title="Team rankings" href="/pro/rankings">
      {data.rankings.map(({region, teams}) => <div key={region} className="home-ranking">
        <RegionBadge region={region}/>
        <ol>{teams.map(team => <li key={team.name}><a href={`/teams/${teamSlug(team.name)}`} target="_self">
          <span className="home-ranking-rank">{team.rank}</span>
          <TeamLogo team={team.name}/>
          <b>{team.name}</b>
          <span className="home-ranking-move" data-move={team.movement === null ? 'new' : Math.sign(team.movement)}>
            {team.movement === null ? 'New' : team.movement > 0 ? <><ArrowUp size={12}/>{team.movement}</>
              : team.movement < 0 ? <><ArrowDown size={12}/>{-team.movement}</> : '–'}
          </span>
          <span className="home-ranking-rating">{Math.round(team.rating)}</span>
        </a></li>)}</ol>
      </div>)}
    </Box>;
    case 'pro-meta': return <Box key={id} size={size} title="Pro meta" href="/pro/drafts" linkLabel="Drafts">
      {data.proMeta?.heroes.length ? <MetaList meta={data.proMeta} stat="presence"/> : <Empty>No pro games on this patch yet.</Empty>}
    </Box>;
    case 'ranked-meta': return <Box key={id} size={size} title="Ranked meta" href="/ranked">
      {data.rankedMeta?.heroes.length ? <MetaList meta={data.rankedMeta} stat="score"/> : <Empty>No ranked games on this patch yet.</Empty>}
    </Box>;
    case 'patch-notes': return <Box key={id} size={size} title="Patch notes"
      href={changelog} linkLabel="Changelog">
      {data.patches.length ? <ol className="home-patches">{data.patches.map((patch, index) => <li key={patch.id} data-latest={index === 0}>
        <a href={changelog} target="_blank" rel="noreferrer">
          {index === 0 && <span className="home-patch-tag">Latest</span>}
          <b>{patch.name}</b>
          <small>{shortDate(Date.parse(patch.id) / 1000)}</small>
        </a>
      </li>)}</ol> : <Empty>No patches found.</Empty>}
    </Box>;
  }
}

export default function HomeBoxes({data, now, live}: {
  data: HomeData; now: number;
  /** The featured match's live series popup, when it is a Night Shift series being played. */
  live?: LiveListing | null;
}) {
  return <main className="home">
    <h1 className="sr-only">DLPRO: Deadlock competitive hub</h1>
    {data.ongoingEvent && <a className="home-banner" href={`/pro/events/${data.ongoingEvent.slug}`} target="_self">
      <span className="home-live">Live</span>
      <b>{data.ongoingEvent.name}</b> is under way<ChevronRight size={16} aria-hidden="true"/>
    </a>}
    <div className="home-grid">{homeLayout.map(({id, size}) => renderBox(id, size, data, now, live))}</div>
  </main>;
}
