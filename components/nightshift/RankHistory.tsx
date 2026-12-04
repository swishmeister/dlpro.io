'use client';

import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react';
import {useRouter} from 'next/navigation';
import {ChartLine, Table2} from 'lucide-react';

export type RankHistoryRow = {
  date: string; label: string; href: string;
  rank: number | null; rating: number; wins: number; losses: number;
  /** 'win' when the team climbed since the date before, 'loss' when it fell. */
  move?: 'win' | 'loss';
};

type Metric = 'rank' | 'elo';

const elo = new Intl.NumberFormat('en-US', {maximumFractionDigits: 0});
const tickDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
const timeOf = (date: string) => Date.parse(`${date}T12:00:00Z`);

const height = 280;
const pad = {top: 18, right: 46, bottom: 30, left: 50};

type Scale = {min: number; max: number; ticks: number[]; inverted: boolean};

/** Round Elo gridlines: the smallest step giving at most 5 intervals across the team's range. */
function eloScale(ratings: number[]): Scale {
  const low = Math.min(...ratings), high = Math.max(...ratings);
  const step = [10, 20, 25, 50, 100, 200, 250, 500].find(size => (Math.ceil(high / size) - Math.floor(low / size)) <= 5) ?? 1000;
  const min = Math.floor(low / step) * step;
  const max = Math.max(Math.ceil(high / step) * step, min + step);
  return {min, max, inverted: false, ticks: Array.from({length: (max - min) / step + 1}, (_, index) => min + index * step)};
}

/** Ranks from #1 (the top) down to the team's lowest, one gridline per place (every other one past 10). */
function rankScale(ranks: number[]): Scale {
  const max = Math.max(2, ...ranks);
  const step = max > 10 ? 2 : 1;
  return {min: 1, max, inverted: true, ticks: Array.from({length: Math.floor((max - 1) / step) + 1}, (_, index) => 1 + index * step)};
}

/* One line over the ranking dates, by rank (#1 at the top) or by Elo (higher at the top). A crosshair snaps
   to the nearest date and a tooltip gives both numbers, the plotted one first; clicking opens that day's
   ranking. Unranked dates (under 5 rated series) break the rank line and are hollow on the Elo line. */
function HistoryChart({rows, selected, metric}: {rows: RankHistoryRow[]; selected: string; metric: Metric}) {
  const router = useRouter();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const oldestFirst = [...rows].reverse();
  // The rank line starts at the team's first placement: the dates before it have nothing to plot.
  const firstRanked = oldestFirst.findIndex(point => point.rank);
  const points = metric === 'rank' && firstRanked > 0 ? oldestFirst.slice(firstRanked) : oldestFirst;
  const value = (point: RankHistoryRow) => metric === 'elo' ? point.rating : point.rank;
  const scale = metric === 'elo' ? eloScale(points.map(point => point.rating))
    : rankScale(points.flatMap(point => point.rank ? [point.rank] : []));
  const format = (tick: number) => metric === 'elo' ? elo.format(tick) : `#${tick}`;
  const first = timeOf(points[0]?.date ?? ''), last = timeOf(points.at(-1)?.date ?? '');
  const plotWidth = Math.max(0, width - pad.left - pad.right);
  const plotHeight = height - pad.top - pad.bottom;
  const x = (date: string) => pad.left + (last > first ? (timeOf(date) - first) / (last - first) : .5) * plotWidth;
  const y = (amount: number) => pad.top + (scale.inverted ? amount - scale.min : scale.max - amount) / (scale.max - scale.min) * plotHeight;
  const xTickCount = Math.max(2, Math.min(points.length, Math.floor(plotWidth / 90)));
  const xTicks = [...new Set(Array.from({length: xTickCount}, (_, index) =>
    Math.round(index * (points.length - 1) / (xTickCount - 1))))].map(index => points[index]).filter(Boolean);

  // The line runs through consecutive plotted dates; a date with nothing to plot (unranked, on the rank line) ends a segment.
  const segments: RankHistoryRow[][] = [[]];
  for (const point of points) {
    if (value(point) === null) segments.push([]);
    else segments.at(-1)!.push(point);
  }

  const nearest = (clientX: number) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return null;
    const at = clientX - box.left;
    let best = 0;
    points.forEach((point, index) => { if (Math.abs(x(point.date) - at) < Math.abs(x(points[best].date) - at)) best = index; });
    return best;
  };
  const onKey = (event: KeyboardEvent) => {
    const current = active ?? points.length - 1;
    if (event.key === 'ArrowLeft') setActive(Math.max(0, current - 1));
    else if (event.key === 'ArrowRight') setActive(Math.min(points.length - 1, current + 1));
    else if (event.key === 'Enter' && active !== null) router.push(points[active].href);
    else return;
    event.preventDefault();
  };
  const hovered = active !== null ? points[active] : undefined;
  const hoveredValue = hovered ? value(hovered) : null;
  // An unranked date on the rank line has no point; its tooltip sits at the bottom of the plot.
  const hoveredY = hoveredValue !== null ? y(hoveredValue) : pad.top + plotHeight;
  const latest = points.findLast(point => value(point) !== null);
  const latestValue = latest ? value(latest) : null;

  return <div className="rank-chart" ref={frame}>
    {width > 0 && <svg width={width} height={height} role="img" tabIndex={0}
      aria-label={`${metric === 'elo' ? 'Elo' : 'Rank'} over time, from ${tickDate(points[0].date)} to ${tickDate(points.at(-1)!.date)}. Use the arrow keys to read each date.`}
      onPointerMove={(event: PointerEvent) => setActive(nearest(event.clientX))}
      onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onKeyDown={onKey}
      onClick={() => { if (hovered) router.push(hovered.href); }}>
      <g className="rank-chart-grid">
        {scale.ticks.map(tick => <g key={tick}>
          <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)}/>
          <text x={pad.left - 10} y={y(tick)} dy="0.35em" textAnchor="end">{format(tick)}</text>
        </g>)}
        {xTicks.map(point => <text key={point.date} x={x(point.date)} y={height - 8} textAnchor="middle">{tickDate(point.date)}</text>)}
      </g>
      {hovered && <line className="rank-chart-crosshair" x1={x(hovered.date)} x2={x(hovered.date)} y1={pad.top - 8} y2={pad.top + plotHeight}/>}
      {segments.filter(segment => segment.length > 1).map(segment => <polyline key={segment[0].date} className="rank-chart-line"
        points={segment.map(point => `${x(point.date)},${y(value(point)!)}`).join(' ')}/>)}
      {points.map((point, index) => {
        const amount = value(point);
        return amount !== null && <circle key={point.date} className="rank-chart-dot"
          data-active={index === active || point.date === selected || undefined} data-unranked={!point.rank || undefined}
          cx={x(point.date)} cy={y(amount)} r={index === active ? 5.5 : 4}/>;
      })}
      {latest && latestValue !== null && <text className="rank-chart-label" x={x(latest.date) + 10} y={y(latestValue)} dy="0.35em">{format(latestValue)}</text>}
    </svg>}
    {hovered && <div className="rank-chart-tooltip" role="status" data-below={hoveredY < 80 || undefined}
      style={{left: Math.min(Math.max(x(hovered.date), 80), width - 80), top: hoveredY}}>
      {metric === 'elo' ? <>
        <strong>{elo.format(hovered.rating)} Elo</strong>
        <span>{hovered.rank ? `Rank #${hovered.rank}` : 'Unranked'}</span>
      </> : <>
        <strong>{hovered.rank ? `#${hovered.rank}` : 'Unranked'}</strong>
        <span>{elo.format(hovered.rating)} Elo</span>
      </>}
      <small>{hovered.label} · {hovered.wins}–{hovered.losses}</small>
    </div>}
  </div>;
}

/* The ranking history panel: a line graph (the default) or a table of rank or Elo over time. */
export default function RankHistory({rows, selected}: {rows: RankHistoryRow[]; selected: string}) {
  const [view, setView] = useState<'table' | 'graph'>('graph');
  const [metric, setMetric] = useState<Metric>('rank');
  return <section aria-labelledby="rank-history">
    <div className="rank-history-head">
      <h2 id="rank-history">Ranking history</h2>
      <div className="rank-history-views" role="group" aria-label="Ranking history view">
        <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={14} aria-hidden="true"/>Table</button>
        <button type="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}><ChartLine size={14} aria-hidden="true"/>Graph</button>
      </div>
    </div>
    {view === 'graph' ? <div className="ranking-matches-wrap rank-chart-wrap">
      <div className="rank-chart-bar">
        <span>{metric === 'rank' ? 'Rank' : 'Elo'} over time</span>
        <div className="rank-history-views" role="group" aria-label="Graph by">
          <button type="button" aria-pressed={metric === 'rank'} onClick={() => setMetric('rank')}>Rank</button>
          <button type="button" aria-pressed={metric === 'elo'} onClick={() => setMetric('elo')}>Elo</button>
        </div>
      </div>
      <HistoryChart rows={rows} selected={selected} metric={metric}/>
    </div>
      : <div className="ranking-matches-wrap"><table className="ranking-matches ranking-history">
        <thead><tr><th>Date</th><th>Rank</th><th>Elo</th><th>Series</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.date} aria-current={row.date === selected ? 'true' : undefined} data-result={row.move}>
          <td><a href={row.href} target="_self">{row.label}</a></td>
          <td>{row.rank ? `#${row.rank}` : <span title="Fewer than 5 rated series">Unranked</span>}</td>
          <td>{elo.format(row.rating)}</td>
          <td>{row.wins}–{row.losses}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
