'use client';

import {useState, type PointerEvent} from 'react';
import {heroTierRules, heroTrendRules, rankHeroTiers, type HeroPick, type HeroTrend, type HeroTrendRules, type RankedHero} from '@/lib/ranked';

const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const count = new Intl.NumberFormat('en-US');
const oneDecimal = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});
const dayParts = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'});
const dayLabel = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
const weekdays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const monthLabel = new Intl.DateTimeFormat('en-US', {month: 'short', timeZone: 'UTC'});
const dayLength = 24 * 60 * 60 * 1000;
const tierNotes: Record<string, string> = {
  F: 'Not picked in this patch',
  U: `Unranked: fewer than ${heroTierRules.minimumPicks} picks`,
};

/** The match's calendar day in Eastern time (the timezone the site shows dates in), as YYYY-MM-DD. */
function dayKey(playedAt: string) {
  const parts = Object.fromEntries(dayParts.formatToParts(new Date(playedAt)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

type MatchDays = Map<string, {matches: Set<string>; heroes: Map<number, Set<string>>}>;

/** Each day's matches played and, per hero, the matches it was picked in. */
function matchDays(matches: readonly HeroPick[]) {
  const days: MatchDays = new Map();
  for (const match of matches) {
    const key = dayKey(match.playedAt);
    const day = days.get(key) ?? {matches: new Set(), heroes: new Map()};
    day.matches.add(match.matchId);
    const picks = day.heroes.get(match.hero.id) ?? new Set();
    picks.add(match.matchId);
    day.heroes.set(match.hero.id, picks);
    days.set(key, day);
  }
  return days;
}

/** Greens in the pick graph (app/tracked-builds.css), besides the grey of days without the hero: five colours in all. */
const heatLevels = 4;

/** Cut points that split every hero's picked days into equal-sized groups by pick rate, one group per shade. Shading
 *  against all heroes' days shows where a day sits in the whole hero pool, not only against this hero's best day. */
function heatBreaks(days: MatchDays) {
  const rates = [...days.values()].flatMap(day => [...day.heroes.values()].map(picks => picks.size / day.matches.size))
    .sort((a, b) => a - b);
  if (!rates.length) return [];
  return Array.from({length: heatLevels - 1}, (_, index) => rates[Math.floor(rates.length * (index + 1) / heatLevels)]);
}

/** The shade for a pick rate: 0 when unpicked, then 1 to heatLevels by the cut points above. */
function heatLevel(rate: number, breaks: readonly number[]) {
  return rate > 0 ? 1 + breaks.filter(limit => rate >= limit).length : 0;
}

/** One entry per calendar day from the first to the last tracked match: matches played and how many had this hero. */
function pickDays(days: MatchDays, heroId: number) {
  const keys = [...days.keys()].sort();
  if (!keys.length) return [];
  const calendar = [];
  for (let time = Date.parse(`${keys[0]}T00:00:00Z`); time <= Date.parse(`${keys.at(-1)}T00:00:00Z`); time += dayLength) {
    const date = new Date(time);
    const day = days.get(date.toISOString().slice(0, 10));
    const played = day?.matches.size ?? 0;
    const picks = day?.heroes.get(heroId)?.size ?? 0;
    calendar.push({date, played, picks, rate: played ? picks / played : 0});
  }
  return calendar;
}

/** Picks by day: a calendar with the weekdays across the top and a row per week, one square per day. Each square's
    green comes from the day's pick rate against every hero's days; hovering shows the hero's games that day. */
function PickGraph({days, breaks}: {days: ReturnType<typeof pickDays>; breaks: readonly number[]}) {
  // The square under the pointer and where its popup sits. One popup for the whole graph follows the pointer from
  // square to square, so moving onto a neighbour (even at its very edge) switches straight to it.
  const [hovered, setHovered] = useState<{index: number; left: number; top: number} | null>(null);
  const lead = days[0].date.getUTCDay();
  const place = (index: number) => ({column: (lead + index) % 7 + 2, row: Math.floor((lead + index) / 7) + 2});
  // A month label beside the week its first tracked day falls in.
  const months = days.flatMap((day, index) => index === 0 || day.date.getUTCDate() === 1
    ? [{row: place(index).row, label: monthLabel.format(day.date)}] : []);
  const labels = months.filter((month, index) => !months[index + 1] || months[index + 1].row !== month.row);
  const labelFor = ({date, picks}: (typeof days)[number]) => `${count.format(picks)} ${picks === 1 ? 'game' : 'games'} on ${dayLabel.format(date)}`;
  const hover = (event: PointerEvent<HTMLDivElement>) => {
    const square = (event.target as HTMLElement).closest<HTMLElement>('.hero-pick-day');
    if (!square) return; // In the gaps between squares the popup stays on the last one.
    const index = Number(square.dataset.index);
    if (hovered?.index !== index) {
      setHovered({index, left: square.offsetLeft + square.offsetWidth / 2, top: square.offsetTop});
    }
  };

  return <div className="hero-pick-scroll">
    <div className="hero-pick-graph" onPointerMove={hover} onPointerLeave={() => setHovered(null)}>
      {weekdays.map((day, index) => <span className="hero-pick-weekday" key={index} style={{gridColumn: index + 2, gridRow: 1}} aria-hidden="true">{day}</span>)}
      {labels.map(({row, label}) => <span className="hero-pick-month" key={row} style={{gridColumn: 1, gridRow: row}} aria-hidden="true">{label}</span>)}
      {days.map((day, index) => {
        const {column, row} = place(index);
        return <span className="hero-pick-day" key={day.date.getTime()} role="img" aria-label={labelFor(day)} data-index={index}
          data-heat={heatLevel(day.rate, breaks)} data-active={hovered?.index === index || undefined} style={{gridColumn: column, gridRow: row}}/>;
      })}
      {hovered && days[hovered.index] && <span className="hero-pick-tooltip" aria-hidden="true"
        style={{left: hovered.left, top: hovered.top}}>{labelFor(days[hovered.index])}</span>}
    </div>
  </div>;
}

export default function HeroStats({hero, trends, matches, tierList}: {
  hero: RankedHero;
  /** Every hero's trend for the selected patch, best first. */
  trends: HeroTrend[];
  /** Every tracked match in the selected patch, for all heroes. */
  matches: readonly HeroPick[];
  /** The tier list the Tier panel follows, when not these trends (the Pro tab follows the Pro meta tier list):
      its trends, the hero roster and its rules. */
  tierList?: {trends: HeroTrend[]; roster: readonly RankedHero[]; rules: HeroTrendRules};
}) {
  const record = trends.find(trend => trend.hero.id === hero.id);
  const games = record?.games ?? 0;
  const wins = record?.wins ?? 0;
  // The Tier panel's trends: the tier list's, else these.
  const ranked = tierList?.trends ?? trends;
  const rank = ranked.findIndex(trend => trend.hero.id === hero.id);
  const trend = ranked[rank] as HeroTrend | undefined;
  const tier = rankHeroTiers(ranked, tierList?.roster ?? [hero], tierList?.rules)
    .find(group => group.heroes.some(entry => entry.hero.id === hero.id))?.tier;
  const allDays = matchDays(matches);
  const days = pickDays(allDays, hero.id);
  const breaks = heatBreaks(allDays);
  const legend = Array.from({length: heatLevels}, (_, index) => {
    const low = index ? breaks[index - 1] : 0, high = breaks[index];
    return high == null ? `${percent.format(low)} or more`
      : index ? `${percent.format(low)} to under ${percent.format(high)}` : `Under ${percent.format(high)}`;
  });

  return <>
    <section className="hero-stat profile-panel" aria-labelledby="hero-stat-games">
      <h2 id="hero-stat-games">Games played</h2>
      <div className="hero-stat-body">
        <div className="hero-record-figures">
          <span className="hero-record-rate"><strong>{record ? <>{oneDecimal.format(record.winRate * 100)}<small>%</small></> : '—'}</strong> win rate</span>
          <span className="hero-record-games"><strong>{count.format(games)}</strong> {games === 1 ? 'game' : 'games'}</span>
        </div>
        <div className="hero-record-bar" data-empty={games === 0 || undefined} role="img"
          aria-label={`${count.format(wins)} wins, ${count.format(games - wins)} losses`}>
          {wins > 0 && <i data-result="win" style={{flexGrow: wins}}/>}
          {games > wins && <i data-result="loss" style={{flexGrow: games - wins}}/>}
        </div>
        <div className="hero-record-split" aria-hidden="true">
          <span><strong>{count.format(wins)}</strong> {wins === 1 ? 'win' : 'wins'}</span>
          <span><strong>{count.format(games - wins)}</strong> {games - wins === 1 ? 'loss' : 'losses'}</span>
        </div>
      </div>
    </section>

    <section className="hero-stat hero-stat-tier profile-panel" data-tier={tier} aria-labelledby="hero-stat-tier">
      <h2 id="hero-stat-tier">Tier</h2>
      <div className="hero-stat-body hero-tier-body">
        <span className="hero-tier-letter"><span className="sr-only">Tier </span>{tier ?? '—'}</span>
        <dl className="hero-tier-facts">
          <div><dt>Trend rank</dt><dd>{trend ? `#${rank + 1} of ${ranked.length}` : '—'}</dd></div>
          <div><dt>Trend score</dt><dd>{trend ? trend.score.toFixed(1) : '—'}</dd></div>
          <div><dt>Pick rate</dt><dd>{percent.format(trend?.presence ?? 0)}</dd></div>
          {ranked[0]?.banRate != null && <div><dt>Ban rate</dt>
            <dd>{trend?.banRate == null ? '—' : percent.format(trend.banRate)}</dd></div>}
          <div><dt>Latest {percent.format(heroTrendRules.recentMatchFraction)} of matches</dt>
            <dd>{trend?.recentPresence == null ? '—' : percent.format(trend.recentPresence)}</dd></div>
        </dl>
        {tier && tierNotes[tier] && <p className="hero-stat-note">{tierNotes[tier]}</p>}
      </div>
    </section>

    <section className="hero-stat profile-panel" aria-labelledby="hero-stat-picks">
      <h2 id="hero-stat-picks">Picks by day</h2>
      <div className="hero-stat-body">
        {days.length ? <>
          <PickGraph days={days} breaks={breaks}/>
          <div className="hero-pick-legend">
            <span>{dayLabel.format(days[0].date)} – {dayLabel.format(days.at(-1)!.date)}</span>
            <span aria-hidden="true">Less<i data-heat={0} title="0 games"/>
              {legend.map((range, index) => <i key={index} data-heat={index + 1} title={range}/>)}More</span>
          </div>
        </> : <p className="hero-stat-note">No tracked games for this selection.</p>}
      </div>
    </section>
  </>;
}
