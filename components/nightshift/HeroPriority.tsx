'use client';

import {useState, type CSSProperties, type ReactNode} from 'react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {draftHeroCatalog} from './SeriesCard';
import SelectMenu from './SelectMenu';

/* Hero priority: every hero drafted, grouped by how often it was picked or banned, with one dot per pick or
   ban (coloured by kind, labelled with the game and team). Used in a series' details and on Draft Stats,
   where the roster also lists the heroes no one drafted. */

const labels = {pick: 'Pick', ban: 'Ban', 'first-ban': 'First-round ban'} as const;
type Kind = keyof typeof labels;
type Dot = {kind: Kind; label: string};

/** One team's draft in one game. Null picks or bans: Liquipedia doesn't list them. */
export type PriorityDraft = {
  game: string; label: string; team: string;
  picks: number[] | null; bans: number[] | null; firstRoundBans?: number[] | null;
};
export type PriorityHero = {id: number; name: string; icon?: string};

/* Dots per line on the compact board, from the games in view: 8 up to 30 games, then one more per four games
   (rounded up to a multiple of 4), up to 40. Over a long period a busy hero's dots stay a few lines deep. */
export function dotsPerLine(games: number) {
  return games <= 30 ? 8 : Math.min(40, Math.ceil(games / 16) * 4);
}

/** Range sizes for grouping counts, smallest first: the smallest that keeps the board to about eight rows wins. */
const steps = [1, 2, 3, 5, 10, 15, 20, 25, 50, 100];
/* Rows of the board: one per exact count, or (compact, over a long period) one per range of counts. Heroes no
   one drafted keep a row of their own either way. */
function boardRows(dots: Map<number, Dot[]>, compact: boolean) {
  const counts = [...new Set([...dots.values()].map(list => list.length))].filter(Boolean);
  const most = Math.max(0, ...counts);
  const size = compact && counts.length > 8 ? steps.find(step => Math.ceil(most / step) <= 8) ?? Math.ceil(most / 8) : 1;
  const rows = new Map<number, {label: string; ids: number[]}>();
  for (const [id, list] of dots) {
    const slot = list.length && Math.floor((list.length - 1) / size) + 1;
    const low = (slot - 1) * size + 1, high = slot * size;
    const label = !slot ? '0' : size === 1 ? String(list.length) : `${low}–${high}`;
    const row = rows.get(slot) ?? {label, ids: []};
    row.ids.push(id);
    rows.set(slot, row);
  }
  return {size, most, rows: [...rows].sort(([a], [b]) => b - a).map(([slot, row]) => ({slot, ...row}))};
}

export default function HeroPriority({drafts, roster = [], title = 'Hero priority', team: chosenTeam, heading = true, compact = false, heroHref, controls}: {
  drafts: PriorityDraft[];
  /** Heroes to list even when no one drafted them (a 0 row). */
  roster?: PriorityHero[];
  title?: string;
  /** The team to show, when the page picks it in its own filters ('' for all); otherwise there's a picker here. */
  team?: string;
  /** The title above the legend; off where the page already names the view. */
  heading?: boolean;
  /** Draft Stats: hero cards as wide as their dots, smaller dots and ranges of counts when there are many games. */
  compact?: boolean;
  /** Where each hero card links (Draft Stats: the hero's pro matches under the same filters); plain cards without it. */
  heroHref?: (heroId: number) => string;
  /** The page's own controls (Draft Stats: the view switch and Filters), on the legend's line at its right. */
  controls?: ReactNode;
}) {
  const [ownTeam, setTeam] = useState('');
  // Dot kinds switched off from the legend: their dots leave the board, and the counts and rows follow.
  const [hidden, setHidden] = useState<Kind[]>([]);
  const toggleKind = (kind: Kind) => setHidden(current => current.includes(kind) ? current.filter(entry => entry !== kind) : [...current, kind]);
  const team = chosenTeam ?? ownTeam;
  const teams = [...new Set(drafts.map(draft => draft.team))].sort((a, b) => a.localeCompare(b));
  const shown = team ? drafts.filter(draft => draft.team === team) : drafts;
  // The games on the board: with a team chosen, only the games that team played (coverage and dot lines count these).
  const games = [...new Set(shown.map(draft => draft.game))];
  const coverage = (field: 'picks' | 'bans' | 'firstRoundBans') =>
    games.filter(game => shown.filter(draft => draft.game === game).every(draft => Array.isArray(draft[field]))).length;

  const dots = new Map<number, Dot[]>(roster.map(hero => [hero.id, []]));
  for (const draft of shown) {
    for (const kind of ['ban', 'pick'] as const) {
      for (const id of (kind === 'ban' ? draft.bans : draft.picks) ?? []) {
        const marked: Kind = kind === 'ban' && draft.firstRoundBans?.includes(id) ? 'first-ban' : kind;
        if (hidden.includes(marked)) continue;
        dots.set(id, [...dots.get(id) ?? [], {kind: marked, label: `${draft.label} · ${draft.team} · ${labels[marked]}`}]);
      }
    }
  }
  const names = new Map(roster.map(hero => [hero.id, hero]));
  // Minimap icons, as in the draft table (the card art when a hero has no icon yet).
  const heroOf = (id: number): PriorityHero => names.get(id)
    ?? {id, name: draftHeroCatalog[id]?.name ?? `Hero ${id}`, icon: heroMinimapIcon(id, draftHeroCatalog[id]?.image ?? '') || undefined};
  const board = boardRows(dots, compact);
  const perLine = dotsPerLine(games.length);
  // Wide lines take slightly smaller dots so two busy heroes still fit side by side.
  const layout = compact ? {'--per-line': perLine, '--dot': perLine > 20 ? '9px' : '11px', '--dot-gap': perLine > 20 ? '4px' : '5px'} as CSSProperties : undefined;
  const drafted = [...dots.values()].some(list => list.length);
  const firstBans = coverage('firstRoundBans'), picks = coverage('picks'), bans = coverage('bans');

  return <section className="series-draft hero-priority">
    {(heading || chosenTeam === undefined) && <div className="series-draft-controls">
      {heading ? <div>
        <h3>{title}</h3>
        <p className="muted">One dot per pick or ban.</p>
      </div> : <span/>}
      <div className="hero-priority-filters">
        {chosenTeam === undefined && teams.length > 1 && <div className="draft-team-label">Team
          <SelectMenu label="Show this team's drafts" value={team} onChange={setTeam}
            options={[{value: '', label: teams.length === 2 ? 'Both teams' : 'All teams'}, ...teams.map(name => ({value: name, label: name}))]}/>
        </div>}
      </div>
    </div>}
    {!drafted && !roster.length ? <p className="empty-state">No Liquipedia draft data is linked for these games.</p> : <>
      <div className="priority-toolbar">
      <ul className="priority-legend" aria-label="Draft dot legend: show or hide each kind of dot">
        {(Object.keys(labels) as Kind[]).map(kind => <li key={kind}>
          <button type="button" className="priority-legend-toggle" aria-pressed={!hidden.includes(kind)} onClick={() => toggleKind(kind)}
            title={`${hidden.includes(kind) ? 'Show' : 'Hide'} ${labels[kind].toLowerCase()}s`}>
            <i className={`priority-dot ${kind}`} aria-hidden="true"/>{labels[kind]}
          </button>
        </li>)}
      </ul>
      {controls}
      </div>
      {games.length > 0 && (firstBans !== games.length || picks !== games.length || bans !== games.length) && <p className="priority-note">
        Liquipedia coverage: {[
          picks !== games.length && `picks for ${picks}`,
          bans !== games.length && `bans for ${bans}`,
          firstBans !== games.length && `first-round bans for ${firstBans}`,
        ].filter(Boolean).join(' · ')} of {games.length} games
      </p>}
      <ol className="priority-board" aria-label="Heroes grouped by draft appearances" data-compact={compact || undefined} style={layout}>
        {board.rows.map(({slot, label, ids}) =>
          <li className="priority-row" key={slot} data-empty={slot === 0 || undefined} data-range={board.size > 1 && slot > 0 || undefined}>
            <strong className="priority-count" aria-label={`${label} draft appearances`}>{label}</strong>
            <ul className="priority-heroes">{ids.map(heroOf)
              .sort((a, b) => (dots.get(b.id)?.length ?? 0) - (dots.get(a.id)?.length ?? 0) || a.name.localeCompare(b.name)).map(hero => {
              const list = dots.get(hero.id) ?? [];
              const picked = list.filter(dot => dot.kind === 'pick').length;
              const summary = `${hero.name}, ${picked} picks, ${list.length - picked} bans`;
              const card = <>
                {hero.icon && <img className="priority-icon" src={hero.icon} alt="" loading="lazy"/>}
                <div className="priority-hero-detail">
                  <strong>{hero.name}</strong>
                  {list.length > 0 && <div className="priority-dots">
                    {list.map(({kind, label}, index) => <i className={`priority-dot ${kind}`} key={index} title={label} role="img" aria-label={label}/>)}
                  </div>}
                </div>
              </>;
              const hint = summary.replaceAll(', ', ' · ');
              return heroHref
                ? <li className="priority-hero-item" key={hero.id}>
                  <a className="priority-hero" href={heroHref(hero.id)} target="_self" aria-label={`${summary}. Open ${hero.name}'s pro matches`}
                    title={`${hint}\nOpen ${hero.name}'s pro matches`}>{card}</a>
                </li>
                : <li className="priority-hero" key={hero.id} aria-label={summary} title={hint}>{card}</li>;
            })}</ul>
          </li>)}
      </ol>
    </>}
  </section>;
}
