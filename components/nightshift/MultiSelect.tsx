'use client';

import {useEffect, useRef, type ReactNode} from 'react';
import {ChevronDown} from 'lucide-react';
import {tierOptions} from '@/lib/draft-filters';

export type MultiOption = {id: string; label: string; count?: number; content?: ReactNode};

/* A dropdown of checkboxes for choosing any mix of options, with an "All" box on top. selected is null when
   every option is chosen (no filter); ticking every box returns null too. Used for the Draft Stats tier filter
   and the filters on hero pages' Pro tab. */
export default function MultiSelect({label, noun, options, selected, onChange, summary: summaryText, className}: {
  /** The control's accessible name, such as "Filter pro matches by region". */
  label: string;
  /** Singular and plural names for the summary, such as ['region', 'regions']. */
  noun: [string, string];
  options: MultiOption[];
  selected: string[] | null;
  onChange: (selected: string[] | null) => void;
  /** Overrides the summary of the choices shown on the closed dropdown. */
  summary?: string;
  className?: string;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const all = useRef<HTMLInputElement>(null);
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
  const ids = options.map(option => option.id);
  const chosen = selected === null ? ids : ids.filter(id => selected.includes(id));
  const everything = selected === null || (ids.length > 0 && chosen.length === ids.length);
  useEffect(() => {
    if (all.current) all.current.indeterminate = !everything && chosen.length > 0;
  }, [everything, chosen.length]);
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter(entry => entry !== id) : [...chosen, id];
    onChange(next.length === ids.length ? null : next);
  };
  const names = options.filter(option => chosen.includes(option.id)).map(option => option.label);
  const summary = summaryText ?? (everything ? `All ${noun[1]}` : !names.length ? `No ${noun[1]}`
    : names.length <= 2 ? names.join(', ') : `${names.length} ${noun[1]}`);

  return <details className={`select multi-select${className ? ` ${className}` : ''}`} ref={menu}>
    <summary aria-label={`${label}: ${summary}`}><span className="multi-select-summary">{summary}</span><ChevronDown size={15} aria-hidden="true"/></summary>
    <fieldset>
      <legend className="sr-only">{label}</legend>
      <label className="multi-select-all">
        <input type="checkbox" ref={all} checked={everything} onChange={() => onChange(everything ? [] : null)}/>
        <span>All {noun[1]}</span>
      </label>
      {options.map(option => <label key={option.id || option.label}>
        <input type="checkbox" checked={chosen.includes(option.id)} onChange={() => toggle(option.id)}/>
        {option.content ?? <span>{option.label}</span>}
        {option.count !== undefined && <small>{option.count} {option.count === 1 ? 'game' : 'games'}</small>}
      </label>)}
      {!options.length && <p className="multi-select-empty">No {noun[1]} for these filters</p>}
    </fieldset>
  </details>;
}

/** The tournament tier dropdown (S to D, and Unrated), each tier with its game count. */
export function TierMultiSelect({label, selected, counts, onChange}: {
  label: string;
  selected: string[] | null;
  counts: Record<string, number>;
  onChange: (selected: string[] | null) => void;
}) {
  const chosen = tierOptions.filter(option => selected === null || selected.includes(option.id));
  const summary = !chosen.length ? 'No tiers' : chosen.length === tierOptions.length ? 'All tiers'
    : `${chosen.map(option => option.label).join(', ')}${chosen.every(option => option.id) ? '-tier' : ''}`;
  return <MultiSelect label={label} noun={['tier', 'tiers']} summary={summary} selected={selected} onChange={onChange}
    options={tierOptions.map(option => ({
      ...option, count: counts[option.id] ?? 0,
      content: <span className="archive-badge event-tier-badge" data-tier={option.id || undefined}>{option.id ? `${option.label}-tier` : option.label}</span>,
    }))}/>;
}
