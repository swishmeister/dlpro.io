'use client';

import {createContext, useContext, useState, useSyncExternalStore, type MouseEvent} from 'react';
import type {BracketStage, EventSeries, EventStage, MatchlistStage, StageMatch, StandingsStage} from '@/lib/events';
import type {OfficialMatch} from '@/lib/pro-archive';
import EventSeriesList from './EventSeriesList';
import {LiveSeriesDialog, type LiveListing} from './LiveSeries';
import SavedMatchDialog, {type SavedMatch} from './SavedMatchDialog';
import {SeriesDialog} from './SeriesOverview';
import {teamSlug} from '@/lib/team-brand';
import {TeamLogo} from './TeamIdentity';

/* An event's format drawn the way Liquipedia lays it out, filled in as teams are placed: group tables
   with their match days, and brackets round by round. Empty slots read TBD. */

const noChanges = () => () => {};
const useTimeZone = () => useSyncExternalStore(noChanges, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => 'UTC');
const liveWindow = 12 * 60 * 60;

type Block =
  | {kind: 'group'; title: string; standings?: StandingsStage; days: MatchlistStage[]}
  | {kind: 'bracket'; stage: BracketStage};

/** Group tables take the match days listed after them; a bracket stands alone. */
function blocks(stages: EventStage[]): Block[] {
  const result: Block[] = [];
  for (const stage of stages) {
    const last = result.at(-1);
    if (stage.kind === 'bracket') result.push({kind: 'bracket', stage});
    else if (stage.kind === 'standings') result.push({kind: 'group', title: stage.title, standings: stage, days: []});
    else if (last?.kind === 'group') last.days.push(stage);
    else result.push({kind: 'group', title: stage.title, days: [stage]});
  }
  return result;
}

/* Played matches open their series' stats (drafts, scoreboards) when the archive has its games. */
const StatsContext = createContext<(match: StageMatch) => (() => void) | undefined>(() => undefined);
/** A click anywhere on a card or row opens the stats, except on a team link inside it. */
const onRowClick = (open?: () => void) => open && ((event: MouseEvent) => {
  if (!(event.target as Element).closest('a, button')) open();
});

const isLive = (match: StageMatch, now: number) => !match.complete && match.startsAt !== undefined
  && match.startsAt <= now && now - match.startsAt < liveWindow;
const sideResult = (match: StageMatch, side: 0 | 1) => match.winner === null ? undefined : match.winner === side ? 'won' : 'lost';
const played = (match: StageMatch, now: number) => match.complete || match.wins[0] + match.wins[1] > 0 || isLive(match, now);

function When({match, zone}: {match: StageMatch; zone: string}) {
  if (!match.date && !match.startsAt) return <span>{match.complete ? '' : 'Date TBA'}</span>;
  const date = match.startsAt ? new Date(match.startsAt * 1000) : new Date(`${match.date}T12:00:00Z`);
  const timeZone = match.startsAt ? zone : 'UTC';
  return <time dateTime={match.startsAt ? date.toISOString() : match.date}>
    {date.toLocaleString('en-US', {month: 'short', day: 'numeric', timeZone})}
    {match.startsAt ? ` · ${date.toLocaleString('en-US', {hour: 'numeric', minute: '2-digit', timeZone})}` : ''}
  </time>;
}

const dayLabel = (match: StageMatch, zone: string) => (match.startsAt ? new Date(match.startsAt * 1000) : new Date(`${match.date}T12:00:00Z`))
  .toLocaleString('en-US', {weekday: 'short', month: 'short', day: 'numeric', timeZone: match.startsAt ? zone : 'UTC'});

function Slot({match, side, now}: {match: StageMatch; side: 0 | 1; now: number}) {
  const team = match.teams[side];
  const result = match.winner === null ? undefined : match.winner === side ? 'won' : 'lost';
  return <div className="tb-slot" data-result={result} data-empty={!team || undefined}>
    {team ? <TeamLogo team={team}/> : <span className="tb-slot-logo" aria-hidden="true"/>}
    {team ? <a href={`/teams/${teamSlug(team)}`} target="_self">{team}</a> : <span className="tb-tbd">TBD</span>}
    <b className="tb-slot-score">{played(match, now) ? match.wins[side] : ''}</b>
  </div>;
}

function MatchCard({match, zone, now}: {match: StageMatch; zone: string; now: number}) {
  const live = isLive(match, now);
  const open = useContext(StatsContext)(match);
  return <div className="tb-match" data-live={live || undefined} data-done={match.complete || undefined}
    data-openable={open ? '' : undefined} onClick={onRowClick(open)}>
    <div className="tb-match-meta">
      {live ? <span className="upcoming-live">Live</span> : <When match={match} zone={zone}/>}
      <span className="tb-match-format">
        Bo{match.bestOf}
        {open && <button type="button" className="tb-stats" onClick={open}
          aria-label={`Match stats: ${match.teams[0]} vs ${match.teams[1]}`}>Stats</button>}
      </span>
    </div>
    <Slot match={match} side={0} now={now}/>
    <Slot match={match} side={1} now={now}/>
  </div>;
}

/* Bracket layouts whose rounds don't simply halve: which matches sit in which column. Keys are Liquipedia's
   (R2M1 is round 2, match 1). Anything else is drawn one column per round. */
const knownLayouts: Record<string, {label: string; columns: {name: string; keys: string[]}[]}[]> = {
  'Bracket/4U4L1D': [
    {label: 'Upper bracket', columns: [
      {name: 'Upper semifinals', keys: ['R1M1', 'R1M2']}, {name: 'Upper final', keys: ['R3M1']}, {name: 'Grand final', keys: ['R4M1']}]},
    {label: 'Lower bracket', columns: [
      {name: 'Lower round 1', keys: ['R1M3', 'R1M4']}, {name: 'Lower semifinal', keys: ['R2M1']}, {name: 'Lower final', keys: ['R3M2']}]},
  ],
  'Bracket/8U4L2DSL1D': [
    {label: 'Upper bracket', columns: [
      {name: 'Upper quarterfinals', keys: ['R1M1', 'R1M2', 'R1M3', 'R1M4']}, {name: 'Upper semifinals', keys: ['R2M1', 'R2M2']},
      {name: 'Upper final', keys: ['R4M1']}, {name: 'Grand final', keys: ['R5M1']}]},
    {label: 'Lower bracket', columns: [
      {name: 'Lower round 1', keys: ['R1M5', 'R1M6']}, {name: 'Lower round 2', keys: ['R2M3', 'R2M4']},
      {name: 'Lower semifinal', keys: ['R3M1']}, {name: 'Lower final', keys: ['R4M2']}]},
  ],
  'Bracket/2L1DU2L1D': [
    {label: 'Upper bracket', columns: [
      {name: 'Upper semifinal', keys: ['R1M1']}, {name: 'Upper final', keys: ['R2M1']}, {name: 'Grand final', keys: ['R3M1']}]},
    {label: 'Lower bracket', columns: [{name: 'Lower semifinal', keys: ['R1M2']}, {name: 'Lower final', keys: ['R2M2']}]},
  ],
};

type Column = {name: string; matches: StageMatch[]};
type Section = {label?: string; columns: Column[]};

const roundNames: Record<number, string> = {1: 'Final', 2: 'Semifinals', 4: 'Quarterfinals', 8: 'Round of 16'};
function sections(stage: BracketStage): Section[] {
  const known = knownLayouts[stage.layout];
  const byKey = new Map(stage.rounds.flatMap(round => round.matches.map(match => [match.key, match] as const)));
  if (known && known.every(section => section.columns.every(column => column.keys.every(key => byKey.has(key))))) {
    return known.map(section => ({label: section.label,
      columns: section.columns.map(column => ({name: column.name, matches: column.keys.map(key => byKey.get(key)!)}))}));
  }
  const rounds = stage.rounds.filter(round => round.matches.length);
  // Counting back from the last round, as long as each round doubles the one after it: Final, Semifinals...
  // Rounds before that (play-ins) are numbered.
  let knockout = rounds.length;
  while (knockout > 0 && rounds[knockout - 1].matches.length === 2 ** (rounds.length - knockout)) knockout--;
  return [{columns: rounds.map((round, index) => ({
    matches: round.matches,
    name: round.header ?? round.matches[0].header
      ?? (index >= knockout ? roundNames[round.matches.length] : undefined)
      ?? `Round ${index + 1}`,
  }))}];
}

function BracketSection({section, zone, now}: {section: Section; zone: string; now: number}) {
  const rows = section.columns[0]?.matches.length ?? 1;
  // Columns line up on a shared grid when each round's matches divide the first round's evenly.
  const aligned = section.columns.every(column => rows % column.matches.length === 0);
  return <div className="tb-section">
    {section.label && <h4>{section.label}</h4>}
    <div className="tb-columns" data-aligned={aligned || undefined} style={{'--tb-rows': rows} as React.CSSProperties}>
      {section.columns.map((column, index) => {
        const before = section.columns[index - 1]?.matches.length;
        const link = !aligned || index === 0 ? undefined
          : before === column.matches.length * 2 ? 'fork' : before === column.matches.length ? 'line' : undefined;
        return <div key={column.name + index} className="tb-column">
          <h5>{column.name}</h5>
          <div className="tb-column-matches">
            {column.matches.map(match => <div key={match.key} className="tb-cell" data-link={link}
              style={aligned ? {gridRow: `span ${rows / column.matches.length}`} : undefined}>
              <MatchCard match={match} zone={zone} now={now}/>
            </div>)}
          </div>
        </div>;
      })}
    </div>
  </div>;
}

type Row = {team: string; wins: number; draws: number; losses: number; mapsWon: number; mapsLost: number};
function standings(days: MatchlistStage[]) {
  const rows = new Map<string, Row>();
  const row = (team: string) => rows.get(team) ?? rows.set(team, {team, wins: 0, draws: 0, losses: 0, mapsWon: 0, mapsLost: 0}).get(team)!;
  for (const match of days.flatMap(day => day.matches)) {
    match.teams.forEach((team, side) => {
      if (!team) return;
      const entry = row(team);
      if (!match.complete) return;
      entry.mapsWon += match.wins[side];
      entry.mapsLost += match.wins[1 - side];
      if (match.winner === null) entry.draws++;
      else if (match.winner === side) entry.wins++;
      else entry.losses++;
    });
  }
  const points = (entry: Row) => entry.wins * 3 + entry.draws;
  return [...rows.values()].sort((a, b) => points(b) - points(a)
    || (b.mapsWon - b.mapsLost) - (a.mapsWon - a.mapsLost) || a.team.localeCompare(b.team));
}

const placeRange = ([from, to]: [number, number]) => from === to ? `Place ${from}` : `Places ${from}–${to}`;

function GroupBlock({block, next, zone, now}: {block: Extract<Block, {kind: 'group'}>; next?: string; zone: string; now: number}) {
  const stats = useContext(StatsContext);
  const table = standings(block.days);
  const places = Math.max(block.standings?.places ?? 0, table.length);
  const advance = block.standings?.advance ?? [];
  const advances = (place: number) => advance.some(([from, to]) => place >= from && place <= to);
  return <div className="tb-group">
    {block.standings && <div className="tb-standings">
      <table>
        <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">W–D–L</th><th scope="col">Maps</th><th scope="col">Pts</th></tr></thead>
        <tbody>{Array.from({length: places}, (_, index) => {
          const entry = table[index];
          return <tr key={index} data-advance={advances(index + 1) || undefined}>
            <td>{index + 1}</td>
            <td>{entry ? <span className="tb-standings-team"><TeamLogo team={entry.team}/>
              <a href={`/teams/${teamSlug(entry.team)}`} target="_self">{entry.team}</a></span> : <span className="tb-tbd">TBD</span>}</td>
            <td>{entry ? <span className="tb-record"><b data-result="won">{entry.wins}</b>–<b>{entry.draws}</b>–<b data-result="lost">{entry.losses}</b></span> : '–'}</td>
            <td>{entry ? `${entry.mapsWon}–${entry.mapsLost}` : '–'}</td>
            <td>{entry ? entry.wins * 3 + entry.draws : '–'}</td>
          </tr>;
        })}</tbody>
      </table>
      {advance.length > 0 && <p className="tb-standings-key"><i aria-hidden="true"/>{advance.map(placeRange).join(', ')} advance{next ? ` to ${next}` : ''}</p>}
    </div>}
    {block.days.length > 0 && <div className="tb-days">
      {block.days.map(day => <section key={day.title} className="tb-day" aria-label={day.title}>
        <h4>{day.title}{day.matches[0]?.date && <span>{dayLabel(day.matches[0], zone)}</span>}</h4>
        <ol>{day.matches.map(match => {
          const live = isLive(match, now);
          const draw = match.complete && match.winner === null;
          const open = stats(match);
          const score = played(match, now) ? <><b data-result={sideResult(match, 0)}>{match.wins[0]}</b>:<b data-result={sideResult(match, 1)}>{match.wins[1]}</b></> : 'vs';
          return <li key={match.key} data-live={live || undefined} data-openable={open ? '' : undefined} onClick={onRowClick(open)}>
            <DayTeam match={match} side={0}/>
            {open ? <button type="button" className="tb-day-score" data-draw={draw || undefined} onClick={open}
              aria-label={`Match stats: ${match.teams[0]} ${match.wins[0]}, ${match.teams[1]} ${match.wins[1]}`}>{score}</button>
              : <span className="tb-day-score" data-draw={draw || undefined}
                aria-label={played(match, now) ? `Score ${match.wins[0]} to ${match.wins[1]}` : 'versus'}>{score}</span>}
            <DayTeam match={match} side={1}/>
          </li>;
        })}</ol>
      </section>)}
    </div>}
  </div>;
}


function DayTeam({match, side}: {match: StageMatch; side: 0 | 1}) {
  const team = match.teams[side];
  return <span className="tb-day-team" data-side={side} data-result={sideResult(match, side)}>
    {team ? <TeamLogo team={team}/> : <span className="tb-slot-logo" aria-hidden="true"/>}
    {team ? <a href={`/teams/${teamSlug(team)}`} target="_self">{team}</a> : <span className="tb-tbd">TBD</span>}
  </span>;
}

const blockTitle = (block: Block) => block.kind === 'group' ? block.title : block.stage.title;
const blockMatches = (block: Block) => block.kind === 'group' ? block.days.flatMap(day => day.matches)
  : block.stage.rounds.flatMap(round => round.matches);

/** The stage to open on: the latest one under way or played, or the first when nothing has started. */
function currentBlock(list: Block[], now: number) {
  const started = list.findLastIndex(block => blockMatches(block).some(match => played(match, now)));
  return Math.max(started, 0);
}

const pairKey = (teams: readonly (string | null)[]) => teams.map(team => team?.toLowerCase() ?? '').sort().join('|');
const daysApart = (a?: string, b?: string) => a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 864e5 : Infinity;

/** The stage a played series belongs to: the one holding a match between the same teams on (about) the same
    day, so a rematch in the playoffs isn't taken for the group game; failing that, by the stage's name. */
function stageOf(series: EventSeries, list: Block[]) {
  const pair = pairKey(series.teams);
  for (const tolerance of [0, 1]) {
    const found = list.findIndex(block => blockMatches(block)
      .some(match => pairKey(match.teams) === pair && daysApart(match.date, series.date) <= tolerance));
    if (found >= 0) return found;
  }
  const group = /group/i.test(series.stage);
  return Math.max(list.findIndex(block => (block.kind === 'group') === group), 0);
}

/* One stage at a time (group stage, playoffs), with a switch between them when the event has more than one.
   The results under it follow the same switch. */
const gameDay = (game: OfficialMatch) => new Date(game.startTime * 1000).toISOString().slice(0, 10);

/** The archived games of a played match: through its series in the bracket data (same teams, about the same
    day), or else the archive's own games between those teams around that day. */
function gamesOf(match: StageMatch, results: EventSeries[], games: OfficialMatch[]) {
  if (!match.teams[0] || !match.teams[1] || match.wins[0] + match.wins[1] === 0) return [];
  const pair = pairKey(match.teams);
  for (const tolerance of [0, 1]) {
    const series = results.find(entry => pairKey(entry.teams) === pair && daysApart(entry.date, match.date) <= tolerance);
    const found = series && games.filter(game => game.event.series?.id === series.id);
    if (found?.length) return found;
  }
  const between = games.filter(game => pairKey(Object.values(game.event.teamNames)) === pair);
  for (const tolerance of [0, 1]) {
    const near = between.filter(game => daysApart(gameDay(game), match.date) <= tolerance);
    if (near.length) return near.filter(game => game.event.series?.id === near[0].event.series?.id);
  }
  // No date to go by (Liquipedia left it out): only when the two teams met just once.
  const ids = new Set(between.map(game => game.event.series?.id ?? game.id));
  return !match.date && ids.size === 1 ? between : [];
}

export default function EventBracket({stages, now, note = true, results = [], games = [], live = [], initialSeries}: {
  stages: EventStage[]; now: number; note?: boolean;
  /** Played series, listed under the stage they belong to. */
  results?: EventSeries[];
  /** The event's archived games, for match stats. */
  games?: OfficialMatch[];
  /** Series being played now, tracked live (Night Shift): their matches open the live series popup. */
  live?: LiveListing[];
  /** A series to open the overview of on arrival (the page's ?series=), when the archive has its games. */
  initialSeries?: string;
}) {
  const seriesGames = (id: string) => [...games.filter(game => game.event.series?.id === id)].sort((a, b) => a.startTime - b.startTime);
  const [series, setSeries] = useState<OfficialMatch[] | null>(() => {
    const found = initialSeries ? seriesGames(initialSeries) : [];
    return found.length ? found : null;
  });
  // Closing an overview opened from the address drops ?series=, so a reload doesn't open it again.
  const closeSeries = () => {
    setSeries(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has('series')) {
      url.searchParams.delete('series');
      window.history.replaceState(window.history.state, '', url);
    }
  };
  const [openGame, setOpenGame] = useState<SavedMatch | null>(null);
  const opener = (found: OfficialMatch[]) => found.length ? () => setSeries([...found].sort((a, b) => a.startTime - b.startTime)) : undefined;
  const [liveOpen, setLiveOpen] = useState<LiveListing | null>(null);
  const liveSeries = (match: StageMatch) => isLive(match, now) && live.find(entry => pairKey(entry.series.teams) === pairKey(match.teams));
  const statsFor = (match: StageMatch) => {
    const playing = liveSeries(match);
    return playing ? () => setLiveOpen(playing) : opener(gamesOf(match, results, games));
  };
  const resultStats = (entry: EventSeries) => opener(games.filter(game => game.event.series?.id === entry.id));
  const zone = useTimeZone();
  const list = blocks(stages);
  // The stage of the series opened from the address, so its results are listed behind the overview; else the current one.
  const [selected, setSelected] = useState(() => {
    const opened = initialSeries ? results.find(entry => entry.id === initialSeries) : undefined;
    const stage = opened ? stageOf(opened, list) : -1;
    return stage >= 0 ? stage : currentBlock(list, now);
  });
  const index = Math.min(selected, list.length - 1);
  const block = list[index];
  const following = list[index + 1];
  const titles = list.map(blockTitle);
  // Two stages can share a title (a qualifier's playoffs and the main event's); number those.
  const label = (at: number) => titles.indexOf(titles[at]) === titles.lastIndexOf(titles[at]) ? titles[at] : `${titles[at]} ${titles.slice(0, at + 1).filter(title => title === titles[at]).length}`;
  const stageResults = results.filter(series => stageOf(series, list) === index);
  return <StatsContext value={statsFor}><div className="tb-format">
    {block && <section className="tb-block" aria-label={label(index)}>
      <div className="tb-block-head">
        <h2>{label(index)}</h2>
        {list.length > 1 && <div className="rank-history-views tb-stage-switch" role="group" aria-label="Event stage">
          {list.map((_, at) => <button key={at} type="button" aria-pressed={at === index} onClick={() => setSelected(at)}>{label(at)}</button>)}
        </div>}
      </div>
      {block.kind === 'group'
        ? <GroupBlock block={block} next={following?.kind === 'bracket' ? following.stage.title : undefined} zone={zone} now={now}/>
        : <div className="tb-bracket">{sections(block.stage).map((section, at) =>
          <BracketSection key={section.label ?? at} section={section} zone={zone} now={now}/>)}</div>}
    </section>}
    {results.length > 0 && <div className="event-body">
      <section aria-labelledby="event-matches">
        <h2 id="event-matches">Results</h2>
        {stageResults.length ? <EventSeriesList series={stageResults} now={now} stats={resultStats} live={live}/>
          : <p className="empty-state upcoming-empty">No results from the {label(index)} yet.</p>}
      </section>
    </div>}
    {note && !results.length && <p className="archive-note">Times are in {zone === 'UTC' ? 'UTC' : 'your local time'}. The format comes from the event&apos;s Liquipedia page and fills in as teams are placed; it refreshes twice a day.</p>}
    {series && <SeriesDialog matches={series} onClose={closeSeries} onOpenGame={match => {
      const found = series.find(entry => entry.id === match.id);
      if (found) setOpenGame({kind: 'official', url: found.detailUrl, event: found.event});
    }}/>}
    {liveOpen && <LiveSeriesDialog entry={liveOpen} onClose={() => setLiveOpen(null)}/>}
    {openGame && <SavedMatchDialog match={openGame} layered={Boolean(series)} onClose={() => setOpenGame(null)}/>}
  </div></StatsContext>;
}
