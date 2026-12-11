import {ArrowDown, ArrowUp, ArrowUpRight, ChevronRight} from 'lucide-react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import MatchTime from './MatchTime';
import PatchSlideshow from './PatchSlideshow';
import type {CSSProperties, ReactNode} from 'react';
import {eventHref} from '@/lib/events';
import {tournamentLogo} from '@/lib/tournament';
import {type HomeBoxId, type HomeBoxSpan, type HomeData, type HomeMeta, type HomePatch, type HomeSeries} from '@/lib/home-boxes';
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
/** How many rows each box lists at each size. Results and upcoming matches show at least this many, and more when
    the boxes beside them make the row taller (see FitList). */
const widgetRows: Record<'results' | 'upcoming' | 'rankings' | 'meta' | 'patches', Record<WidgetSize, number>> = {
  results: {small: 3, medium: 5, large: 8},
  upcoming: {small: 6, medium: 6, large: 8},
  rankings: {small: 5, medium: 5, large: 5},
  // Small and medium meta lists match the team rankings box beside them (two regions of 5).
  meta: {small: 9, medium: 9, large: 8},
  patches: {small: 4, medium: 4, large: 3},
};

/** A home page box. backdrop: art behind the top of the box that fades into the card, as a slideshow when
    there is more than one image. */
function Box({title, icon, span, href, linkLabel, backdrop, children}: {
  title: string; icon?: ReactNode; span: HomeBoxSpan; href?: string; linkLabel?: string; backdrop?: string[]; children: ReactNode;
}) {
  return <section className="home-box" data-span={span} data-widget={widgetSize(span)} data-backdrop={backdrop?.length ? '' : undefined} aria-label={title}>
    {backdrop?.length ? <PatchSlideshow images={backdrop}/> : null}
    {/* With a page to go to, the heading links there too, across the whole top bar (see .home-box-title). */}
    <header className="home-box-head" data-linked={href ? '' : undefined}>
      <h2>{href ? <a className="home-box-title" href={href} target="_self">{icon}{title}</a> : <>{icon}{title}</>}</h2>
      {href && <a className="home-box-more" href={href} target="_self" tabIndex={-1} aria-hidden="true">
        {linkLabel ?? 'View all'}<ChevronRight size={15} aria-hidden="true"/></a>}
    </header>
    <div className="home-box-body">{children}</div>
  </section>;
}

const Empty = ({children}: {children: ReactNode}) => <p className="home-box-empty">{children}</p>;

/** A list of game rows that fills the height its box gets from the row it sits in, showing only whole rows, and
    never makes that row taller than minRows would (see .home-fit in app/home.css). */
const FitList = ({minRows, children}: {minRows: number; children: ReactNode}) =>
  <div className="home-fit" style={{'--rows': minRows} as CSSProperties}><ol className="home-results">{children}</ol></div>;

/** An event page that opens with this series' overview (see EventBracket's initialSeries). */
const seriesHref = (entry: HomeSeries) => `${eventHref(entry.event.title)}?series=${encodeURIComponent(entry.series.id)}`;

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
    {/* A result card opens the event with the series overview showing; its tournament name opens just the event. */}
    {!popup && <a className="home-matchup-cover" href={result ? seriesHref(entry) : eventHref(event.title)} target="_self"
      aria-label={`${result ? 'Series overview' : 'Event'}: ${series.teams[0]} vs ${series.teams[1]}`}/>}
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

/** A team's side of a result or upcoming row; score is left out before a series starts. */
const RowTeam = ({team, side, won, score}: {team: string; side: number; won?: boolean; score?: number}) =>
  <span className="home-result-team" data-side={side} data-won={won}>
    <TeamLogo team={team}/><b>{team}</b>{score !== undefined && <strong>{score}</strong>}
  </span>;

/** A live or upcoming series as a compact row: the teams, the score once it has started (else VS), and
    when it starts, in the visitor's time zone. A Night Shift series being played opens its live series
    overview (live: its popup's data). */
function UpcomingRow({entry, live}: {entry: HomeSeries; live?: LiveListing}) {
  const {series, event} = entry;
  const started = entry.live || series.wins[0] + series.wins[1] > 0;
  const content = <>
    <RowTeam team={series.teams[0]} side={0} score={started ? series.wins[0] : undefined}/>
    <span className="home-result-mid">{started ? '–' : 'VS'}</span>
    <RowTeam team={series.teams[1]} side={1} score={started ? series.wins[1] : undefined}/>
    <small>{entry.live ? <span className="home-live">Live</span> : <MatchTime startsAt={series.startsAt} date={series.date}/>}
      <span className="home-result-event">· {event.name}</span></small>
  </>;
  return <li data-live={entry.live || undefined}>{live
    ? <LiveSeriesLink entry={live} className="home-result home-upcoming">{content}</LiveSeriesLink>
    : <a className="home-result home-upcoming" href={eventHref(event.title)} target="_self">{content}</a>}</li>;
}

function ResultRow({entry}: {entry: HomeSeries}) {
  const {series, event} = entry;
  return <li><a className="home-result" href={seriesHref(entry)} target="_self" data-winner={series.winner ?? undefined}>
    <RowTeam team={series.teams[0]} side={0} won={series.winner === 0} score={series.wins[0]}/>
    <span className="home-result-mid">–</span>
    <RowTeam team={series.teams[1]} side={1} won={series.winner === 1} score={series.wins[1]}/>
    <small>{event.name} · {shortDate(entry.time)}</small>
  </a></li>;
}

function MetaList({meta, rows}: {meta: HomeMeta; rows: number}) {
  return <>
    <p className="home-box-note">{meta.games.toLocaleString('en-US')} games</p>
    <ol className="home-meta">
      {meta.heroes.slice(0, rows).map(({hero, href, stats}, index) => <li key={hero.id}>
        <a href={href} target="_self">
          <span className="home-meta-rank">{index + 1}</span>
          <img src={heroMinimapIcon(hero.id, hero.image)} alt="" loading="lazy"/>
          <b>{hero.name}</b>
          {stats.map(stat => <span key={stat.label} className="home-meta-stat" data-tier={typeof stat.value === 'string' ? stat.value : undefined}>
            <small>{stat.label}</small>{stat.value === null ? '–' : typeof stat.value === 'number' ? percent(stat.value)
              : <span className="home-meta-tier">{stat.value}</span>}</span>)}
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
      {data.upcomingMatches.length ? <FitList minRows={rows('upcoming')}>{data.upcomingMatches.map(entry =>
        <UpcomingRow key={`${entry.event.slug}-${entry.series.id}`} entry={entry} live={live[entry.series.id]}/>)}</FitList>
        : <Empty>No matches are scheduled right now.</Empty>}
    </Box>;
    case 'featured-result': return <Box key={id} span={span} title="Featured result">
      {data.featuredResult ? <Matchup entry={data.featuredResult} now={now} result story={data.featuredResult.storyLine}/> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'recent-results': return <Box key={id} span={span} title="Recent results" href="/pro">
      {data.recentResults.length ? <FitList minRows={rows('results')}>{data.recentResults.map(entry =>
        <ResultRow key={`${entry.event.slug}-${entry.series.id}`} entry={entry}/>)}</FitList> : <Empty>No results yet.</Empty>}
    </Box>;
    case 'team-rankings': return <Box key={id} span={span} title="Team rankings" href="/pro/rankings">
      <div className="home-rankings">{data.rankings.map(({region, teams}) => <div key={region} className="home-ranking">
        <RegionBadge region={region}/>
        <ol>{teams.slice(0, rows('rankings')).map(team => <li key={team.name}><a href={`/pro/rankings/${teamSlug(team.name)}?region=${region}`} target="_self">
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
      {data.proMeta?.heroes.length ? <MetaList meta={data.proMeta} rows={rows('meta')}/> : <Empty>No pro games on this patch yet.</Empty>}
    </Box>;
    case 'ranked-meta': return <Box key={id} span={span} title="Ranked meta" href="/ranked?view=tiers" linkLabel="Full tier list">
      {data.rankedMeta?.heroes.length ? <MetaList meta={data.rankedMeta} rows={rows('meta')}/> : <Empty>No ranked games on this patch yet.</Empty>}
    </Box>;
    case 'patch-notes': {
      const latest = data.patches[0];
      const details = (patch: HomePatch) => <>
        <b>{patch.name}</b>
        <small>{shortDate(Date.parse(patch.id) / 1000)}{patch.visual && ' · Visual only, no gameplay changes'}</small>
      </>;
      // Half width and up, the newest patch's wide Steam banner fills the top of the box and fades into the
      // card, with the patch's name on the fade (the 16:9 thumbnail, cropped, when the post has no banner),
      // then a slideshow of the images in its post; the older patches are listed below it.
      const cover = latest?.banner ?? latest?.image;
      const art = size !== 'small' && cover ? [...new Set([cover, ...latest.slides ?? []])] : undefined;
      const listed = art ? data.patches.slice(1, rows('patches')) : data.patches.slice(0, rows('patches'));
      const list = <ol className="home-patches">{listed.map(patch => <li key={patch.id} data-latest={patch === latest}>
        <a href={patch.link ?? changelog} target="_blank" rel="noreferrer">
          {patch === latest && <span className="home-patch-tag">Latest</span>}
          {details(patch)}
        </a>
      </li>)}</ol>;
      return <Box key={id} span={span} title="Patch notes" backdrop={art}>
        {!data.patches.length ? <Empty>No patches found.</Empty> : <>
          {/* The whole banner area opens the patch notes (see .home-patch-lead::before). */}
          {art && <a className="home-patch-lead" href={latest.link ?? changelog} target="_blank" rel="noreferrer">
            <span className="home-patch-tag">Latest</span>{details(latest)}
            <span className="home-patch-open" aria-hidden="true">Read the patch notes<ArrowUpRight size={13}/></span>
          </a>}
          {listed.length > 0 && list}
        </>}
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
