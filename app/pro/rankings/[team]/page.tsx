import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {ArrowLeft} from 'lucide-react';
import {EventTierBadge} from '@/components/nightshift/ArchiveBadges';
import ProArchiveNav from '@/components/nightshift/ProArchiveNav';
import RankHistory from '@/components/nightshift/RankHistory';
import {TeamLogo} from '@/components/nightshift/TeamIdentity';
import {currentTime} from '@/lib/clock';
import {teamSlug} from '@/lib/team-brand';
import {tournamentLogo} from '@/lib/tournament';
import {rankingCalendar, rankingDetails, rankingRegions, type RankingRegion, type RatingLogEntry} from '@/lib/team-ranking-history';

export const metadata: Metadata = {title: 'Ranking details · Pro Hub · DLPRO'};
export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{team: string}>;
  searchParams: Promise<{region?: string | string[]; date?: string | string[]}>;
};

const elo = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const signed = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'always'});
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'});
const dayOf = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);
const regionNames: Record<RankingRegion, string> = {NA: 'North America', EU: 'Europe'};

/** Green when the team climbed since the ranking date before, red when it fell. */
function rankMove(rank: number | null, before: number | null | undefined) {
  if (!rank) return undefined;
  if (!before) return before === null ? 'win' : undefined;
  return rank < before ? 'win' : rank > before ? 'loss' : undefined;
}

function MatchResult({entry, team}: {entry: RatingLogEntry; team: string}) {
  const won = entry.kind === 'win';
  return <tr data-result={entry.kind}>
    <td><span className="ranking-match-teams">
      <TeamLogo team={team}/><a href={`/teams/${teamSlug(team)}`} target="_self">{team}</a>
      <span className="ranking-match-vs">vs.</span>
      <TeamLogo team={entry.opponent ?? ''}/>
      <a href={`/teams/${teamSlug(entry.opponent ?? '')}`} target="_self">{entry.opponent}</a>
    </span></td>
    <td><span className="ranking-match-event">
      {entry.event && tournamentLogo(entry.event) && <img src={tournamentLogo(entry.event)} alt="" width={16} height={16} loading="lazy"/>}
      <span>{entry.event ?? 'Bracket result'}{entry.stage && <small>{entry.stage}</small>}</span>
    </span></td>
    <td className="ranking-match-tier">{entry.tier ? <EventTierBadge tier={entry.tier}/> : '–'}</td>
    <td className="ranking-match-score" title={shortDate(dayOf(entry.time))}>
      {entry.score ? <><b data-win={entry.score[0] > entry.score[1] || undefined}>{entry.score[0]}</b>:<b data-win={entry.score[1] > entry.score[0] || undefined}>{entry.score[1]}</b></>
        : <b data-win={won || undefined}>{won ? 'W' : 'L'}</b>}
    </td>
    <td className="ranking-match-elo" data-trend={entry.change >= 0 ? 'up' : 'down'}>{signed.format(entry.change)}</td>
    <td className="ranking-match-total">{elo.format(entry.rating)}</td>
  </tr>;
}

/* HLTV-style "ranking details" for one team: its rank on every ranking date up to the chosen one,
   and the Elo changes that moved it. */
export default async function RankingDetailsPage({params, searchParams}: PageProps) {
  const [{team: slug}, query] = await Promise.all([params, searchParams]);
  const now = currentTime();
  const region: RankingRegion = rankingRegions.find(entry => entry === query.region) ?? 'NA';
  const {dates} = rankingCalendar(now);
  const latest = dates.at(-1)?.date ?? '';
  const date = typeof query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
    && query.date >= (dates[0]?.date ?? '') && query.date <= latest ? query.date : latest;
  const details = rankingDetails(region, slug, date, now);
  if (!details) notFound();
  const {team, history, log} = details;
  const current = history[0];
  const matches = log.filter(entry => entry.kind === 'win' || entry.kind === 'loss');
  const sum = (kind: RatingLogEntry['kind']) => log.filter(entry => entry.kind === kind)
    .reduce((total, entry) => ({count: total.count + 1, total: total.total + entry.change}), {count: 0, total: 0});
  const bonus = sum('attendance'), decay = sum('inactive');
  const best = history.reduce<number | null>((top, entry) => entry.rank && (!top || entry.rank < top) ? entry.rank : top, null);
  const rankingHref = (on: string) => {
    const search = new URLSearchParams({region});
    if (on !== latest) search.set('date', on);
    return `/pro/rankings?${search}`;
  };

  return <div className="app"><main className="pro-hub">
    <ProArchiveNav current="rankings"/>
    <a className="ranking-details-back" href={rankingHref(date)} target="_self">
      <ArrowLeft size={15} aria-hidden="true"/>{regionNames[region]} ranking on {shortDate(date)}
    </a>
    <header className="ranking-details-head">
      <TeamLogo team={team}/>
      <div>
        <h1><a href={`/teams/${teamSlug(team)}`} target="_self" title={`${team} team page`}>{team}</a></h1>
        <p>Ranking details · {regionNames[region]} · as of {shortDate(date)}</p>
      </div>
      <dl className="ranking-details-stats">
        <div><dt>Rank</dt><dd>{current?.rank ? `#${current.rank}` : '–'}</dd></div>
        <div><dt>Elo</dt><dd>{current ? elo.format(current.rating) : '–'}</dd></div>
        <div><dt>Series</dt><dd>{current ? `${current.wins}–${current.losses}` : '–'}</dd></div>
        <div><dt>Best rank</dt><dd>{best ? `#${best}` : '–'}</dd></div>
      </dl>
    </header>
    <div className="ranking-details">
      <section aria-labelledby="elo-changes">
        <h2 id="elo-changes">Matches included in ranking</h2>
        {matches.length ? <div className="ranking-matches-wrap"><table className="ranking-matches">
          <thead><tr><th>Match</th><th>Event</th><th>Tier</th><th>Result</th><th>Elo</th><th>Total Elo</th></tr></thead>
          <tbody>{matches.map((entry, index) => <MatchResult key={`${entry.time}:${index}`}entry={entry} team={team}/>)}</tbody>
        </table></div> : <p className="empty-state">No rated series by this date.</p>}
        {(bonus.count > 0 || decay.count > 0) && <p className="ranking-matches-extra">
          {bonus.count > 0 && <>Plus <b data-trend="up">{signed.format(bonus.total)}</b> Elo from {bonus.count} event attendance {bonus.count === 1 ? 'bonus' : 'bonuses'}</>}
          {bonus.count > 0 && decay.count > 0 && ' and '}
          {decay.count > 0 && <><b data-trend="down">{signed.format(decay.total)}</b> from {decay.count} inactive {decay.count === 1 ? 'week' : 'weeks'}</>}.
        </p>}
      </section>
      <RankHistory selected={date} rows={history.map((entry, index) => ({
        ...entry, label: shortDate(entry.date), href: rankingHref(entry.date), move: rankMove(entry.rank, history[index + 1]?.rank),
      }))}/>
    </div>
    <p className="archive-note">Elo from official A- and B-tier series, attendance bonuses and inactivity decay, replayed to the end of the chosen day.
      Ranks count teams with 5 or more rated series.</p>
  </main></div>;
}
