import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {ArrowLeft, ExternalLink} from 'lucide-react';
import LiveMatch from '@/components/nightshift/LiveMatch';
import {previewSpeed} from '@/lib/live-preview.mjs';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import {TeamLogo} from '@/components/nightshift/TeamIdentity';
import {currentTime} from '@/lib/clock';
import {seriesLive} from '@/lib/events';
import {eventLink, findSeries, liveTeam, previewSeries, readLiveGame} from '@/lib/live-match';
import {streamFor} from '@/lib/live-streams';
import {teamSlug} from '@/lib/team-brand';
import draftHeroes from '@/lib/data/draft-heroes.json';
import '@/app/live-match.css';

type PageProps = {searchParams: Promise<{series?: string; match?: string; preview?: string}>};

/** The series a request is for: ?series=, or with ?preview and no series, the newest Night Shift series. */
const seriesFor = (query: {series?: string; preview?: string}) =>
  query.series ? findSeries(query.series) : query.preview !== undefined ? previewSeries() : null;

export async function generateMetadata({searchParams}: PageProps): Promise<Metadata> {
  const found = seriesFor(await searchParams);
  return {title: found ? `${found.series.teams.join(' vs ')} · Live · DLPRO` : 'Live match · DLPRO'};
}
export const dynamic = 'force-dynamic';

/* A series being played now: the tournament's stream beside a scoreboard that updates as the game goes. */
export default async function LivePage({searchParams}: PageProps) {
  const query = await searchParams;
  const found = seriesFor(query);
  if (!found) notFound();
  const {event, series} = found;
  const now = currentTime();
  const stream = streamFor(event);
  // Live tracking is for Night Shift only: other tournaments have no stream to read match IDs from.
  if (!stream) notFound();
  // ?preview plays a simulated game, to see the page working when no game is on.
  const preview = query.preview !== undefined;
  // ?match= starts on a match by hand, before (or without) the watcher reporting one.
  const manualMatch = /^\d{6,12}$/.test(query.match ?? '') ? Number(query.match) : null;
  const game = preview ? null : await readLiveGame(series.id).catch(() => null);
  const heroes = Object.fromEntries(Object.entries(draftHeroes as Record<string, {name: string; image: string}>)
    .map(([id, hero]) => [id, {name: hero.name, image: hero.image}]));

  return <div className="app"><main className="pro-hub live-page">
    <ProArchiveNav current="upcoming"/>
    <a className="ranking-details-back" href={eventLink(event)} target="_self"><ArrowLeft size={15} aria-hidden="true"/>{event.name}</a>
    <header className="live-head">
      <span className="live-head-meta">
        {preview ? <span className="event-status" data-status="upcoming">Preview</span>
          : seriesLive(series, now) || series.complete ? null : <span className="event-status" data-status="upcoming">Scheduled</span>}
        <span>{event.name} · {series.stage} · Bo{series.bestOf}</span>
      </span>
      <div className="live-head-teams">
        {series.teams.map((team, side) => <a key={side} className="live-head-team" data-side={side} href={`/teams/${teamSlug(team)}`} target="_self"
          data-won={series.winner === side || undefined}>
          <TeamLogo team={team}/><b>{team}</b>
        </a>)}
        <strong className="live-head-score" aria-label={`Series score ${series.wins[0]} to ${series.wins[1]}`}>
          {series.wins[0]}<span>–</span>{series.wins[1]}
        </strong>
      </div>
      <a className="event-source" href={stream.watchUrl} target="_blank" rel="noreferrer">
        Watch on {stream.platform}<ExternalLink size={13} aria-hidden="true"/></a>
    </header>
    <div className="live-layout" data-stream="">
      <div className="live-stream">
        <iframe src={stream.embedUrl} title={`${event.name} stream`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen/>
      </div>
      <LiveMatch seriesId={series.id} teams={series.teams.map(liveTeam)} heroes={heroes} initialGame={game}
        manualMatch={manualMatch} complete={series.complete} preview={preview}/>
    </div>
    <p className="archive-note"><span>{preview ? <>This is a preview: the scoreboard plays a simulated game at {previewSpeed}× speed, with made-up stats. </> : null}Live stats come from the game&apos;s broadcast through the <a href="https://api.deadlock-api.com/docs" target="_blank" rel="noreferrer">Deadlock API</a>,
      about 20 seconds behind the game; the scoreboard updates every 30 seconds. The series score updates when Liquipedia does; full match stats join the archive after the game.</span></p>
  </main></div>;
}
