import {ArrowDown, ArrowUp, ChevronRight} from 'lucide-react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import type {ReactNode} from 'react';
import {eventHref} from '@/lib/events';
import {tournamentLogo} from '@/lib/tournament';
import {type HomeBoxId, type HomeBoxSpan, type HomeData, type HomeMeta, type HomeSeries} from '@/lib/home-boxes';
import {teamSlug} from '@/lib/team-brand';
import {EventTierBadge, RegionBadge} from './ArchiveBadges';
import {LiveSeriesLink, type LiveListing} from './LiveSeries';
import {TeamLogo} from './TeamIdentity';

/** Deadlock's news on Steam, where every patch is posted: for a patch without its own post link. */
const changelog = 'https://store.steampowered.com/news/app/1422450';
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const shortDate = (seconds: number) => new Date(seconds * 1000).toLocaleDateString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});

function startsIn(seconds: number, now: number) {
  const minutes = Math.round((seconds - now) / 60);
  if (minutes <= 0) return 'Starting soon';
  if (minutes < 60) return `In ${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `In ${hours} h` : `In ${Math.round(hours / 24)} days`;
}

/* Boxes work like phone widgets: the width a box earns from its importance (lib/home-ranking.ts) picks a
   size, and a bigger size shows more. small is 3 or 4 of the grid's 12 columns, medium 6, large 8 or more. */
type WidgetSize = 'small' | 'medium' | 'large';
const widgetSize = (span: HomeBoxSpan): WidgetSize => span >= 8 ? 'large' : span === 6 ? 'medium' : 'small';
/** How many rows each box lists at each size. */
const widgetRows: Record<'results' | 'rankings' | 'meta' | 'patches', Record<WidgetSize, number>> = {
  results: {small: 3, medium: 5, large: 8},
  rankings: {small: 5, medium: 5, large: 5},
  // Small and medium meta lists match the team rankings box beside them (two regions of 5).
  meta: {small: 9, medium: 9, large: 8},
  patches: {small: 4, medium: 4, large: 3},
};

function Box({title, icon, span, href, linkLabel, children}: {
  title: string; icon?: ReactNode; span: HomeBoxSpan; href?: string; linkLabel?: string; children: ReactNode;
}) {
  return <section className="home-box" data-span={span} data-widget={widgetSize(span)} aria-label={title}>
    <header className="home-box-head">
      <h2>{icon}{title}</h2>
      {href && <a href={href} target="_self">{linkLabel ?? 'View all'}<ChevronRight size={15} aria-hidden="true"/></a>}
    </header>
    <div className="home-box-body">{children}</div>
  </section>;
}

const Empty = ({children}: {children: ReactNode}) => <p className="home-box-empty">{children}</p>;

/** Two teams facing off, large: used by the featured match and featured result. Its tournament (logo and
    name, as in the series overview) links to the event page, and the link covers the whole card. A Night
    Shift series being played opens its live series overview instead (live: its popup's data). */
function Matchup({entry, now, result, live, story}: {entry: HomeSeries; now: number; result?: boolean; live?: LiveListing | null; story?: string}) {
  const {series, event} = entry;
  const popup = entry.live && live;
  const logo = tournamentLogo(event.name);
  const tournament = <>{logo && <img src={logo} alt="" width={22} height={22}/>}<strong>{event.name}</strong></>;
  const decided = result && series.winner !== null;
  const wins = (side: number) => <b data-won={decided ? series.winner === side : undefined}>{series.wins[side]}</b>;
  const middle = result || entry.live || series.wins[0] + series.wins[1] > 0
    ? <strong className="home-matchup-score">{wins(0)}<span className="home-matchup-dash">–</span>{wins(1)}</strong>
    : <strong className="home-matchup-vs">VS</strong>;
  const content = <>
    <span className="home-matchup-meta">
      {popup ? <span className="home-matchup-tournament">{tournament}</span>
        : <a className="home-matchup-tournament" href={eventHref(event.title)} target="_self">{tournament}</a>}
      <EventTierBadge tier={event.tier}/>
      {entry.live ? <span className="home-live">Live</span>
        : <span>{result ? shortDate(entry.time) : series.startsAt ? startsIn(series.startsAt, now) : shortDate(entry.time)}</span>}
    </span>
    <span className="home-matchup-teams">
      {series.teams.map((team, side) => <span key={side} className="home-matchup-team" data-side={side}
        data-won={result ? series.winner === side : undefined}>
        <TeamLogo team={team}/><b>{team}</b>
      </span>)}
      {middle}
    </span>
    <span className="home-matchup-event">{series.stage} · Best of {series.bestOf}</span>
    {story && <span className="home-matchup-story">{story}</span>}
  </>;
  return popup ? <LiveSeriesLink entry={live} className="home-matchup">{content}</LiveSeriesLink>
    : <div className="home-matchup" data-linked
      data-result={result || undefined} data-winner={result ? series.winner ?? undefined : undefined}>{content}</div>;
}

/** A live or upcoming series as a compact row: the teams, the score once it has started (else VS), and
    when it starts. A Night Shift series being played opens its live series overview (live: its popup's data). */
function UpcomingRow({entry, now, live}: {entry: HomeSeries; now: number; live?: LiveListing}) {
  const {series, event} = entry;
  const started = entry.live || series.wins[0] + series.wins[1] > 0;
  const content = <>
    {series.teams.map((team, side) => <span key={side} className="home-result-team" data-side={side}>
      <TeamLogo team={team}/><b>{team}</b>{started && <strong>{series.wins[side]}</strong>}
    </span>)}
    {!started && <span className="home-upcoming-vs">VS</span>}
    <small>{entry.live ? <span className="home-live">Live</span>
      : series.startsAt ? startsIn(series.startsAt, now) : shortDate(entry.time)} · {event.name}</small>
  </>;
  return <li data-live={entry.live || undefined}>{live
    ? <LiveSeriesLink entry={live} className="home-result home-upcoming">{content}</LiveSeriesLink>
    : <a className="home-result home-upcoming" href={eventHref(event.title)} target="_self">{content}</a>}</li>;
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

function MetaList({meta, stat, rows}: {meta: HomeMeta; stat: 'presence' | 'score'; rows: number}) {
  return <>
    <p className="home-box-note">{meta.games.toLocaleString('en-US')} games</p>
    <ol className="home-meta">
      {meta.heroes.slice(0, rows).map((trend, index) => <li key={trend.hero.id}>
        <a href={`/heroes/${trend.hero.id}`} target="_self">
          <span className="home-meta-rank">{index + 1}</span>
          <img src={heroMinimapIcon(trend.hero.id, trend.hero.image)} alt="" loading="lazy"/>
          <b>{trend.hero.name}</b>
          <span className="home-meta-stat"><small>{stat === 'presence' ? 'Pick' : 'Win'}</small>
            {percent(stat === 'presence' ? trend.presence : trend.winRate)}</span>
          {/* Pro meta shows ban rate (– when too few games have known bans); ranked meta, pick rate. */}
          <span className="home-meta-stat"><small>{stat === 'presence' ? 'Ban' : 'Pick'}</small>
            {stat === 'presence' ? trend.banRate === null ? '–' : percent(trend.banRate) : percent(trend.presence)}</span>
        </a>
      </li>)}
    </ol>
  </>;
}

function renderBox(id: HomeBoxId, span: HomeBoxSpan, data: HomeData, now: number, live: Record<string, LiveListing>) {
  const size = widgetSize(span);
  const rows = (list: keyof typeof widgetRows) => widgetRows[list][size];
  switch (id) {
    case 'upcoming-matches': return <Box key={id} span={span}
      title={data.upcomingMatches.some(entry => entry.live) ? 'Live & upcoming' : 'Upcoming matches'} href="/pro/upcoming" linkLabel="Schedule">
      {data.upcomingMatches.length ? <ol className="home-results">{data.upcomingMatches.slice(0, rows('results')).map(entry =>
        <UpcomingRow key={`${entry.event.slug}-${entry.series.id}`} entry={entry} now={now} live={live[entry.series.id]}/>)}</ol>
        : <Empty>No matches are scheduled right now.</Empty>}
    </Box>;
    case 'featured-result': return <Box key={id} span={span} title="Featured result">
      {data.featuredResult ? <Matchup entry={data.featuredResult} now={now} result story={data.featuredResult.storyLine}/> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'recent-results': return <Box key={id} span={span} title="Recent results" href="/pro">
      {data.recentResults.length ? <ol className="home-results">{data.recentResults.slice(0, rows('results')).map(entry =>
        <ResultRow key={`${entry.event.slug}-${entry.series.id}`} entry={entry}/>)}</ol> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'team-rankings': return <Box key={id} span={span} title="Team rankings" href="/pro/rankings">
      <div className="home-rankings">{data.rankings.map(({region, teams}) => <div key={region} className="home-ranking">
        <RegionBadge region={region}/>
        <ol>{teams.slice(0, rows('rankings')).map(team => <li key={team.name}><a href={`/teams/${teamSlug(team.name)}`} target="_self">
          <span className="home-ranking-rank">{team.rank}</span>
          <TeamLogo team={team.name}/>
          <b>{team.name}</b>
          <span className="home-ranking-move" data-move={team.movement === null ? 'new' : Math.sign(team.movement)}>
            {team.movement === null ? 'New' : team.movement > 0 ? <><ArrowUp size={12}/>{team.movement}</>
              : team.movement < 0 ? <><ArrowDown size={12}/>{-team.movement}</> : '–'}
          </span>
          {size === 'large' && <span className="home-ranking-record">{team.wins}–{team.losses}</span>}
          <span className="home-ranking-rating">{Math.round(team.rating)}</span>
        </a></li>)}</ol>
      </div>)}</div>
    </Box>;
    case 'pro-meta': return <Box key={id} span={span} title="Pro meta" href="/pro/drafts" linkLabel="Drafts">
      {data.proMeta?.heroes.length ? <MetaList meta={data.proMeta} stat="presence" rows={rows('meta')}/> : <Empty>No pro games on this patch yet.</Empty>}
    </Box>;
    case 'ranked-meta': return <Box key={id} span={span} title="Ranked meta" href="/ranked">
      {data.rankedMeta?.heroes.length ? <MetaList meta={data.rankedMeta} stat="score" rows={rows('meta')}/> : <Empty>No ranked games on this patch yet.</Empty>}
    </Box>;
    case 'patch-notes': {
      const latest = data.patches[0];
      // Full size shows the newest patch's Steam thumbnail beside the list.
      const thumbnail = size === 'large' && latest?.image;
      const list = <ol className="home-patches">{data.patches.slice(0, rows('patches')).map((patch, index) => <li key={patch.id} data-latest={index === 0}>
        <a href={patch.link ?? changelog} target="_blank" rel="noreferrer">
          {index === 0 && <span className="home-patch-tag">Latest</span>}
          <b>{patch.name}</b>
          <small>{shortDate(Date.parse(patch.id) / 1000)}{patch.visual && ' · Visual only, no gameplay changes'}</small>
        </a>
      </li>)}</ol>;
      return <Box key={id} span={span} title="Patch notes" href={changelog} linkLabel="Steam news">
        {!data.patches.length ? <Empty>No patches found.</Empty>
          : thumbnail ? <div className="home-patch-feature">
            <a className="home-patch-thumb" href={latest.link ?? changelog} target="_blank" rel="noreferrer">
              <img src={thumbnail} alt={`${latest.name} on Steam`} loading="lazy"/>
            </a>
            {list}
          </div>
          : list}
      </Box>;
    }
  }
}

export default function HomeBoxes({data, now, live}: {
  data: HomeData; now: number;
  /** Live series popups by series id, for the Night Shift series being played. */
  live?: Record<string, LiveListing>;
}) {
  return <main className="home">
    <h1 className="sr-only">DLPRO: Deadlock competitive hub</h1>
    <div className="home-grid">{data.layout.map(({id, span}) => renderBox(id, span, data, now, live ?? {}))}</div>
  </main>;
}
