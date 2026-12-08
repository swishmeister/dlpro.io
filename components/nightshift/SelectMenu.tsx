'use client';

import {useEffect, useId, useRef} from 'react';
import {Check, ChevronDown} from 'lucide-react';

/** icon: an image shown before the label, in the menu and on the button (e.g. a hero's minimap icon). */
export type SelectMenuOption<T extends string | number> = {value: T; label: string; icon?: string};

/* A single-choice dropdown drawn like the multi-select ones (same button, same menu colours), in place of the
   browser's native select, whose open list can't be styled. Its choices are radio buttons, so arrow keys move
   between them; picking one closes the menu. Closes on a click or focus outside it, or Escape. */
export default function SelectMenu<T extends string | number>({label, value, options, onChange, className}: {
  /** The control's accessible name, such as "Filter scrims by region". */
  label: string;
  value: T;
  options: SelectMenuOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const name = useId();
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
  const chosen = options.find(option => option.value === value);
  const current = chosen?.label ?? '';
  const choose = (next: T) => {
    onChange(next);
    if (menu.current) menu.current.open = false;
    menu.current?.querySelector('summary')?.focus();
  };

  return <details className={`select multi-select select-menu${className ? ` ${className}` : ''}`} ref={menu}>
    <summary aria-label={`${label}: ${current}`}>
      {chosen?.icon && <img className="select-menu-icon" src={chosen.icon} alt=""/>}
      <span className="multi-select-summary">{current}</span><ChevronDown size={15} aria-hidden="true"/></summary>
    <fieldset>
      <legend className="sr-only">{label}</legend>
      {options.map(option => <label key={String(option.value)} data-selected={option.value === value || undefined}>
        <input type="radio" className="sr-only" name={name} checked={option.value === value} onChange={() => choose(option.value)}
          onClick={() => option.value === value && choose(option.value)}/>
        {option.icon && <img className="select-menu-icon" src={option.icon} alt="" loading="lazy"/>}
        <span>{option.label}</span>
        {option.value === value && <Check size={14} aria-hidden="true"/>}
      </label>)}
    </fieldset>
  </details>;
}
