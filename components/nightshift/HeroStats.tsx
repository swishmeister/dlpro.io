import type {CSSProperties} from 'react';
import {heroTierRules, heroTrendRules, rankHeroTiers, type HeroPick, type HeroTrend, type RankedHero} from '@/lib/ranked';

const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
const count = new Intl.NumberFormat('en-US');
const oneDecimal = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});
const dayParts = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'});
const dayLabel = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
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

/** One entry per calendar day from the first to the last tracked match: matches played and how many had this hero. */
function pickDays(matches: readonly HeroPick[], heroId: number) {
  const days = new Map<string, {matches: Set<string>; picks: Set<string>}>();
  for (const match of matches) {
    const key = dayKey(match.playedAt);
    const day = days.get(key) ?? {matches: new Set(), picks: new Set()};
    day.matches.add(match.matchId);
    if (match.hero.id === heroId) day.picks.add(match.matchId);
    days.set(key, day);
  }
  const keys = [...days.keys()].sort();
  if (!keys.length) return [];
  const calendar = [];
  for (let time = Date.parse(`${keys[0]}T00:00:00Z`); time <= Date.parse(`${keys.at(-1)}T00:00:00Z`); time += dayLength) {
    const date = new Date(time);
    const day = days.get(date.toISOString().slice(0, 10));
    const played = day?.matches.size ?? 0;
    const picks = day?.picks.size ?? 0;
    calendar.push({date, played, picks, rate: played ? picks / played : 0});
  }
  return calendar;
}

export default function HeroStats({hero, trends, matches}: {
  hero: RankedHero;
  /** Every hero's trend for the selected patch, best first. */
  trends: HeroTrend[];
  /** Every tracked match in the selected patch, for all heroes. */
  matches: readonly HeroPick[];
}) {
  const rank = trends.findIndex(trend => trend.hero.id === hero.id);
  const trend = trends[rank] as HeroTrend | undefined;
  const games = trend?.games ?? 0;
  const wins = trend?.wins ?? 0;
  const tier = rankHeroTiers(trends, [hero]).find(group => group.heroes.some(entry => entry.hero.id === hero.id))?.tier;
  const days = pickDays(matches, hero.id);
  const peak = Math.max(0, ...days.map(day => day.rate));

  return <>
    <section className="hero-stat profile-panel" aria-labelledby="hero-stat-games">
      <h2 id="hero-stat-games">Games played</h2>
      <div className="hero-stat-body">
        <div className="hero-record-figures">
          <span className="hero-record-rate"><strong>{trend ? <>{oneDecimal.format(trend.winRate * 100)}<small>%</small></> : '—'}</strong> win rate</span>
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
          <div><dt>Trend rank</dt><dd>{trend ? `#${rank + 1} of ${trends.length}` : '—'}</dd></div>
          <div><dt>Trend score</dt><dd>{trend ? trend.score.toFixed(1) : '—'}</dd></div>
          <div><dt>Pick rate</dt><dd>{percent.format(trend?.presence ?? 0)}</dd></div>
          {trends[0]?.banRate != null && <div><dt>Ban rate</dt>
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
          <div className="hero-pick-calendar">
            {weekdays.map(day => <span className="hero-pick-weekday" key={day} aria-hidden="true">{day[0]}</span>)}
            {days.map(({date, played, picks, rate}, index) => {
              const label = `${dayLabel.format(date)}: ${played
                ? `picked in ${count.format(picks)} of ${count.format(played)} ${played === 1 ? 'match' : 'matches'} (${percent.format(rate)})`
                : 'no matches tracked'}`;
              // The faintest picked day still reads as picked; the busiest day is the full colour.
              const heat = picks && peak ? 20 + 80 * rate / peak : 0;
              return <span className="hero-pick-day" key={date.getTime()} role="img" aria-label={label} title={label}
                data-played={played > 0} data-month-start={date.getUTCDate() === 1 || undefined}
                style={{'--heat': `${heat.toFixed(0)}%`, gridColumnStart: index === 0 ? date.getUTCDay() + 1 : undefined} as CSSProperties}>
                {date.getUTCDate()}
              </span>;
            })}
          </div>
          <div className="hero-pick-legend">
            <span>{dayLabel.format(days[0].date)} – {dayLabel.format(days.at(-1)!.date)}</span>
            <span aria-hidden="true">Less<i style={{'--heat': '0%'} as CSSProperties}/><i style={{'--heat': '35%'} as CSSProperties}/>
              <i style={{'--heat': '65%'} as CSSProperties}/><i style={{'--heat': '100%'} as CSSProperties}/>More</span>
          </div>
          <p className="hero-stat-note">Colour shows the share of each day’s matches with {hero.name}.</p>
        </> : <p className="hero-stat-note">No tracked games for this selection.</p>}
      </div>
    </section>
  </>;
}
