'use client';

import {Search, X} from 'lucide-react';
import {useEffect, useId, useMemo, useRef, useState} from 'react';
import {matchesName} from '@/lib/name-search';
import type {SearchEntry} from '@/lib/site-search';
import {TeamLogo} from './TeamIdentity';

const groups: {kind: SearchEntry['kind']; title: string}[] = [
  {kind: 'player', title: 'Players'}, {kind: 'team', title: 'Teams'},
  {kind: 'event', title: 'Tournaments'}, {kind: 'hero', title: 'Heroes'},
];
const perGroup = 5;

// The index is fetched once per page load, the first time the bar is used, and shared by every render.
let loading: Promise<SearchEntry[]> | null = null;
const loadIndex = () => loading ??= fetch('/api/search').then(response => {
  if (!response.ok) throw new Error(`Search index returned HTTP ${response.status}.`);
  return response.json() as Promise<SearchEntry[]>;
}).catch(error => { loading = null; throw error; });

const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-US');
/** Lower is better: the name starts with the query, then a word in it does, then it only contains it. */
function rank(entry: SearchEntry, query: string) {
  const names = [entry.name, ...entry.aliases ?? []];
  if (!names.some(name => matchesName(name, query))) return null;
  const wanted = normalize(query.trim());
  const name = normalize(entry.name);
  if (name === wanted) return 0;
  if (name.startsWith(wanted)) return 1;
  if (name.split(/[\s\-_.]+/).some(word => word.startsWith(wanted))) return 2;
  return 3;
}

function EntryIcon({entry}: {entry: SearchEntry}) {
  if (entry.kind === 'hero' && entry.icon) return <img className="site-search-icon" src={entry.icon} alt="" loading="lazy"/>;
  if (entry.kind === 'team') return <span className="site-search-icon"><TeamLogo team={entry.name}/></span>;
  return null;
}

/* The search bar in the site header, on every page: players, teams, tournaments and heroes, grouped, five of each.
   Arrow keys move through the results, Enter opens one, Escape closes; "/" anywhere on the page focuses the bar. */
export default function SiteSearch() {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState<SearchEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const load = () => {
    if (index) return;
    loadIndex().then(entries => { setIndex(entries); setFailed(false); }, () => setFailed(true));
  };

  useEffect(() => {
    const close = (event: Event) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const focusKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
        target.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('focusin', close);
    document.addEventListener('keydown', focusKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('focusin', close);
      document.removeEventListener('keydown', focusKey);
    };
  }, []);

  const searching = query.trim().length > 0;
  const sections = useMemo(() => {
    if (!index || !searching) return [];
    return groups.map(group => {
      const found = index.filter(entry => entry.kind === group.kind)
        .flatMap(entry => { const score = rank(entry, query); return score === null ? [] : [{entry, score}]; })
        // Best match first; among equals, the index's own order (players and heroes by name, tournaments newest first).
        .sort((a, b) => a.score - b.score).slice(0, perGroup);
      return {...group, best: found[0]?.score ?? Infinity, entries: found.map(({entry}) => entry)};
    }).filter(section => section.entries.length)
      // The group with the closest match leads (an exact hero name above players who merely contain it).
      .sort((a, b) => a.best - b.best);
  }, [index, query, searching]);
  const results = sections.flatMap(section => section.entries);
  const shown = open && searching;
  const optionId = (position: number) => `${listId}-option-${position}`;

  const go = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    setOpen(false);
    window.location.assign(entry.href);
  };

  return <div className="site-search" ref={root}>
    <Search className="site-search-glass" size={16} aria-hidden="true"/>
    <input ref={input} type="search" role="combobox" aria-label="Search players, teams, tournaments and heroes"
      aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
      aria-activedescendant={shown && results[active] ? optionId(active) : undefined}
      placeholder="Search players, teams, tournaments, heroes" autoComplete="off" spellCheck={false} value={query}
      onFocus={() => { load(); setOpen(true); }}
      onChange={event => { load(); setQuery(event.target.value); setActive(0); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setOpen(true);
          if (results.length) setActive(current => (current + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          go(results[active]);
        } else if (event.key === 'Escape') {
          if (open && searching) setOpen(false);
          else { setQuery(''); input.current?.blur(); }
        }
      }}/>
    {query ? <button type="button" className="site-search-clear" aria-label="Clear search"
      onClick={() => { setQuery(''); input.current?.focus(); }}><X size={15}/></button>
      : <kbd className="site-search-key" aria-hidden="true">/</kbd>}
    {shown && <div className="site-search-panel">
      {!index ? <p className="site-search-note" role="status">{failed ? 'Search is unavailable right now.' : 'Loading…'}</p>
        : !results.length ? <p className="site-search-note" role="status">No players, teams, tournaments or heroes match “{query.trim()}”.</p>
        : <ul id={listId} role="listbox" aria-label="Search results">
          {sections.map(section => <li key={section.kind} role="presentation">
            <span className="site-search-group" role="presentation">{section.title}</span>
            <ul role="presentation">{section.entries.map(entry => {
              const position = results.indexOf(entry);
              return <li key={entry.href} role="presentation">
                <a id={optionId(position)} role="option" aria-selected={position === active} href={entry.href} target="_self"
                  tabIndex={-1} onPointerMove={() => setActive(position)}>
                  <EntryIcon entry={entry}/>
                  <span className="site-search-text"><strong>{entry.name}</strong>{entry.detail && <small>{entry.detail}</small>}</span>
                </a>
              </li>;
            })}</ul>
          </li>)}
        </ul>}
    </div>}
  </div>;
}
