'use client';

import {useEffect, useRef, type ReactNode} from 'react';
import {ChevronDown, SlidersHorizontal} from 'lucide-react';

/* A "Filters" button opening a panel of advanced filters, beside the standard ones that always show.
   active: how many of its filters are narrowing the list, shown as a badge on the button. Closes on a
   click or focus outside it, or Escape. */
export default function FilterMenu({active, children, label = 'Filters'}: {active: number; children: ReactNode; label?: string}) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      // A dropdown open inside the panel closes first (its own Escape); the next one closes the panel.
      if (event.key !== 'Escape' || !menu.current?.open || menu.current.querySelector('.filter-menu-panel details[open]')) return;
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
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
  return <details className="filter-menu" ref={menu}>
    <summary aria-label={`${label}${active ? `: ${active} on` : ''}`}>
      <SlidersHorizontal size={15} aria-hidden="true"/>{label}
      {active > 0 && <span className="filter-menu-count" aria-hidden="true">{active}</span>}
      <ChevronDown size={15} aria-hidden="true"/>
    </summary>
    <div className="filter-menu-panel" role="group" aria-label={label}>{children}</div>
  </details>;
}

/** One labelled row in the panel. */
export function FilterMenuRow({label, children}: {label: string; children: ReactNode}) {
  return <div className="filter-menu-row"><span>{label}</span>{children}</div>;
}
