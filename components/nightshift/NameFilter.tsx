'use client';

import {useId, useState, type KeyboardEvent} from 'react';
import {ChevronDown, Search, X} from 'lucide-react';
import {matchesName} from '@/lib/name-search';

export default function NameFilter({label, allLabel, choices, value, onChange}: {
  label: string;
  allLabel: string;
  choices: {id: number; name: string; icon?: string}[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const selected = choices.find(choice => String(choice.id) === value)?.name;
  const options: {id: string; name: string; icon?: string}[] = [
    ...(!query.trim() ? [{id: '', name: allLabel}] : []),
    ...choices.filter(choice => matchesName(choice.name, query)).map(choice => ({...choice, id: String(choice.id)})),
  ];

  function show() {
    setOpen(true);
    setQuery('');
    setActive(0);
  }

  function choose(id: string) {
    onChange(id);
    setOpen(false);
    setQuery('');
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
      else if (options.length) {
        const next = Math.min(options.length - 1, Math.max(0, active + (event.key === 'ArrowDown' ? 1 : -1)));
        setActive(next);
        document.getElementById(`${id}-option-${next}`)?.scrollIntoView({block: 'nearest'});
      }
    } else if (event.key === 'Enter' && open && options[active]) {
      event.preventDefault();
      choose(options[active].id);
    }
  }

  return <div className="name-filter">
    <div className="name-filter-control">
      <Search size={15} aria-hidden="true"/>
      <input type="text" role="combobox" aria-label={label} aria-autocomplete="list" autoComplete="off"
        aria-expanded={open} aria-controls={open ? id : undefined}
        aria-activedescendant={open && options[active] ? `${id}-option-${active}` : undefined}
        placeholder={selected ?? allLabel} value={open ? query : selected ?? ''}
        onFocus={show} onClick={() => {if (!open) show();}} onBlur={() => setOpen(false)}
        onChange={event => {setQuery(event.target.value); setOpen(true); setActive(0);}} onKeyDown={handleKey}/>
      {value
        ? <button type="button" aria-label={`Clear ${label.toLowerCase()} filter`} onClick={() => choose('')}><X size={14}/></button>
        : <ChevronDown size={14} aria-hidden="true"/>}
    </div>
    {open && <ul id={id} className="name-filter-options" role="listbox" aria-label={label}>
      {options.map((option, index) => <li id={`${id}-option-${index}`} key={option.id} role="option"
        aria-selected={value === option.id} data-active={active === index}
        onMouseMove={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => choose(option.id)}>
        {option.icon && <img className="name-filter-icon" src={option.icon} alt="" width={23} height={23}/>}
        <span>{option.name}</span>
      </li>)}
      {!options.length && <li role="presentation" className="name-filter-empty">No matches</li>}
    </ul>}
  </div>;
}
