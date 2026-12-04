'use client';

import {useEffect, useMemo, useRef, useState, type CSSProperties} from 'react';
import {ChevronDown, CircleDot, Table2, X} from 'lucide-react';
import type {DraftGame, DraftHero} from '@/lib/draft-stats';
import HeroPriority from './HeroPriority';

type Row = {hero: DraftHero; picked: number; picks: number; wins: number; scored: number; banned: number; present: number};
type SortKey = 'hero' | 'pick' | 'ban' | 'presence' | 'win';
const percent = (value: number, total: number) => total ? `${(value * 100 / total).toFixed(1)}%` : '—';
/** Tournament tiers to filter by; games from events without a tier sit under Unrated. */
const tierOptions = [{id: 'S', label: 'S'}, {id: 'A', label: 'A'}, {id: 'B', label: 'B'}, {id: 'C', label: 'C'}, {id: 'D', label: 'D'}, {id: '', label: 'Unrated'}];
const defaultTiers = ['A', 'B'];
const regions = [{id: '', label: 'All regions'}, {id: 'NA', label: 'NA'}, {id: 'EU', label: 'EU'}, {id: 'International', label: 'International'}];

/* Per hero, over the games shown: picks (a game counts once even if both teams took the hero), bans,
   presence (picked or banned in the game) and win rate when picked (each team's pick scored on its own). */
function heroRows(games: DraftGame[], heroes: DraftHero[]) {
  const rows = new Map<number, Row>(heroes.map(hero => [hero.id, {hero, picked: 0, picks: 0, wins: 0, scored: 0, banned: 0, present: 0}]));
  for (const game of games) {
    const picked = new Set<number>(), banned = new Set<number>();
    for (const side of game.sides) {
      for (const id of side.picks) {
        picked.add(id);
        const row = rows.get(id);
        if (!row) continue;
        row.picks++;
        if (side.won !== null) { row.scored++; if (side.won) row.wins++; }
      }
      for (const id of side.bans ?? []) banned.add(id);
    }
    for (const id of picked) { const row = rows.get(id); if (row) row.picked++; }
    for (const id of banned) { const row = rows.get(id); if (row) row.banned++; }
    for (const id of new Set([...picked, ...banned])) { const row = rows.get(id); if (row) row.present++; }
  }
  return [...rows.values()];
}

const sorters: Record<SortKey, (a: Row, b: Row) => number> = {
  hero: (a, b) => a.hero.name.localeCompare(b.hero.name),
  pick: (a, b) => b.picked - a.picked,
  ban: (a, b) => b.banned - a.banned,
  presence: (a, b) => b.present - a.present,
  // Heroes picked more often first among equal win rates; unscored heroes last.
  win: (a, b) => (b.scored ? b.wins / b.scored : -1) - (a.scored ? a.wins / a.scored : -1) || b.scored - a.scored,
};

/* Tournament tiers as a dropdown of checkboxes (any mix of tiers), each with its game count. */
function TierSelect({selected, counts, onToggle}: {selected: string[]; counts: Record<string, number>; onToggle: (tier: string) => void}) {
  const menu = useRef<HTMLDetailsElement>(null);
  // Closes on a click or focus outside it, or Escape.
  useEffect(() => {
    const close = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menu.current?.open) { menu.current.open = false; menu.current.querySelector('summary')?.focus(); }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  const chosen = tierOptions.filter(option => selected.includes(option.id));
  const summary = !chosen.length ? 'No tiers' : chosen.length === tierOptions.length ? 'All tiers'
    : `${chosen.map(option => option.label).join(', ')}${chosen.every(option => option.id) ? '-tier' : ''}`;
  return <details className="select draft-tier-select" ref={menu}>
    <summary aria-label={`Filter drafts by tournament tier: ${summary}`}>{summary}<ChevronDown size={15} aria-hidden="true"/></summary>
    <fieldset>
      <legend className="sr-only">Tournament tiers</legend>
      {tierOptions.map(option => <label key={option.label}>
        <input type="checkbox" checked={selected.includes(option.id)} onChange={() => onToggle(option.id)}/>
        <span className="archive-badge event-tier-badge" data-tier={option.id || undefined}>{option.id ? `${option.label}-tier` : option.label}</span>
        <small>{counts[option.id] ?? 0} {counts[option.id] === 1 ? 'game' : 'games'}</small>
      </label>)}
    </fieldset>
  </details>;
}

export default function DraftStats({games, heroes, patches}: {
  games: DraftGame[]; heroes: DraftHero[]; patches: {id: string; name: string}[];
}) {
  const [patch, setPatch] = useState(patches[0]?.id ?? '');
  const [region, setRegion] = useState('');
  const [tiers, setTiers] = useState<string[]>(defaultTiers);
  const [event, setEvent] = useState('');
  const toggleTier = (tier: string) => setTiers(current => current.includes(tier) ? current.filter(entry => entry !== tier) : [...current, tier]);
  const inScope = useMemo(() => games.filter(game => (!patch || game.patch === patch) && (!region || game.region === region)), [games, patch, region]);
  const [sort, setSort] = useState<SortKey>('presence');
  const [view, setView] = useState<'table' | 'priority'>('priority');
  const [team, setTeam] = useState('');
  const inTiers = useMemo(() => inScope.filter(game => tiers.includes(game.tier)), [inScope, tiers]);
  // Tournaments within the patch, region and tiers chosen, newest first (the games come newest first).
  const events = useMemo(() => [...new Set(inTiers.map(game => game.event))], [inTiers]);
  // A tournament chosen before the other filters changed drops back to all tournaments if it's out of scope.
  const shownEvent = events.includes(event) ? event : '';
  const shown = useMemo(() => shownEvent ? inTiers.filter(game => game.event === shownEvent) : inTiers, [inTiers, shownEvent]);
  const rows = useMemo(() => heroRows(shown, heroes).sort((a, b) => sorters[sort](a, b) || sorters.presence(a, b) || sorters.hero(a, b)),
    [shown, heroes, sort]);
  const absent = rows.filter(row => !row.present).length;
  const teams = useMemo(() => [...new Set(shown.flatMap(game => game.sides.map(side => side.team)))].sort((a, b) => a.localeCompare(b)), [shown]);
  // A team picked before the other filters changed drops back to all teams if it has no games left.
  const shownTeam = teams.includes(team) ? team : '';
  /** Clearing shows everything: every patch, region, tier, tournament and team. */
  const filtered = patch !== '' || region !== '' || tiers.length !== tierOptions.length || shownEvent !== '' || shownTeam !== '';
  const clearFilters = () => {
    setPatch(''); setRegion(''); setTiers(tierOptions.map(option => option.id)); setEvent(''); setTeam('');
  };
  const tierCounts = Object.fromEntries(tierOptions.map(option => [option.id, inScope.filter(game => game.tier === option.id).length]));
  const header = (key: SortKey, label: string, title?: string) => <th scope="col" aria-sort={sort === key ? (key === 'hero' ? 'ascending' : 'descending') : undefined}>
    <button type="button" onClick={() => setSort(key)} title={title ?? `Sort by ${label.toLowerCase()}`} aria-pressed={sort === key}>{label}</button>
  </th>;

  return <section className="draft-stats" aria-labelledby="draft-stats-title">
    <header className="draft-stats-head">
      <div>
        <h2 id="draft-stats-title">Hero draft stats</h2>
        <p>{shown.length} official {shown.length === 1 ? 'game' : 'games'} with full drafts · picks and bans from Liquipedia
          {shown.length > 0 && absent > 0 && <> · {absent} {absent === 1 ? 'hero' : 'heroes'} never picked or banned</>}</p>
      </div>
      <div className="ranked-filters draft-filters">
        <label className="select">
          <select aria-label="Filter drafts by patch" value={patch} onChange={event => setPatch(event.target.value)}>
            <option value="">All patches</option>
            {patches.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true"/>
        </label>
        <label className="select">
          <select aria-label="Filter drafts by region" value={region} onChange={event => setRegion(event.target.value)}>
            {regions.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true"/>
        </label>
        <TierSelect selected={tiers} counts={tierCounts} onToggle={toggleTier}/>
        <label className="select draft-event-select">
          <select aria-label="Filter drafts by tournament" value={shownEvent} onChange={change => setEvent(change.target.value)}>
            <option value="">All tournaments</option>
            {events.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true"/>
        </label>
        {view === 'priority' && teams.length > 1 && <label className="select">
          <select aria-label="Show one team's drafts" value={shownTeam} onChange={event => setTeam(event.target.value)}>
            <option value="">All teams</option>
            {teams.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden="true"/>
        </label>}
        <button type="button" className="draft-clear" onClick={clearFilters} disabled={!filtered}>
          <X size={14} aria-hidden="true"/>Clear filters
        </button>
        <div className="rank-history-views draft-views" role="group" aria-label="Draft stats view">
          <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={14} aria-hidden="true"/>Table</button>
          <button type="button" aria-pressed={view === 'priority'} onClick={() => setView('priority')}><CircleDot size={14} aria-hidden="true"/>Hero priority</button>
        </div>
      </div>
    </header>
    {view === 'priority' && shown.length > 0 ? <HeroPriority roster={heroes} team={shownTeam} heading={false} compact
      drafts={shown.flatMap(game => game.sides.map(side => ({game: game.id, label: game.label, ...side})))}/>
    : shown.length ? <div className="draft-table-wrap"><table className="draft-table">
      <thead><tr>
        {header('hero', 'Hero')}
        {header('pick', 'Picked', 'Sort by pick rate: games the hero was picked in')}
        {header('ban', 'Banned', 'Sort by ban rate: games the hero was banned in')}
        {header('presence', 'Presence', 'Sort by presence: games the hero was picked or banned in')}
        {header('win', 'Win rate', 'Sort by win rate when picked')}
      </tr></thead>
      <tbody>{rows.map(row => <tr key={row.hero.id} data-absent={!row.present || undefined}>
        <th scope="row"><a href={`/heroes/${row.hero.id}`} target="_self"><img src={row.hero.icon} alt="" loading="lazy"/>{row.hero.name}</a></th>
        <td><strong>{percent(row.picked, shown.length)}</strong><small>{row.picked}</small></td>
        <td><strong>{percent(row.banned, shown.length)}</strong><small>{row.banned}</small></td>
        <td className="draft-presence" style={{'--presence': `${shown.length ? row.present * 100 / shown.length : 0}%`} as CSSProperties}>
          <strong>{percent(row.present, shown.length)}</strong><small>{row.present}</small>
        </td>
        <td><strong>{percent(row.wins, row.scored)}</strong><small>{row.scored ? `${row.wins}–${row.scored - row.wins}` : '—'}</small></td>
      </tr>)}</tbody>
    </table></div>
      : <p className="empty-state">No drafted games for this patch, region and tier.</p>}
    {view === 'table' && <p className="archive-note">Rates are out of all games shown. Win rate counts each team that picked the hero. Dimmed heroes weren&apos;t picked or banned in these games.</p>}
  </section>;
}
