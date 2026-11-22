'use client';

import {useState} from 'react';
import {ChevronRight, Search, X} from 'lucide-react';
import {matchesName} from '@/lib/name-search';

type IndexedPlayer = {id: number; name: string; ranked: number; pro: number};

export default function PlayerSearch({players}: {players: IndexedPlayer[]}) {
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const results = searching ? players.filter(player => matchesName(player.name, query)) : [];

  return <main className="player-search-page">
    <div className="player-search-content">
      <h1>Find a player</h1>
      <form className="player-search-input" onSubmit={event => {
        event.preventDefault();
        if (results.length === 1) window.location.assign(`/players/${results[0].id}`);
      }}>
        <Search size={23} aria-hidden="true"/>
        <input type="search" aria-label="Search players" placeholder="Search player names" value={query}
          onChange={event => setQuery(event.target.value)} autoComplete="off"/>
        {query && <button type="button" aria-label="Clear player search" onClick={() => setQuery('')}><X size={18}/></button>}
      </form>
      {searching && <div className="player-search-results">
        <p className="muted" aria-live="polite">
          {results.length ? `${results.length} ${results.length === 1 ? 'player' : 'players'} found` : 'No tracked players match that name.'}
        </p>
        <ul aria-label="Player search results">
          {results.map(player => <li key={player.id}>
            <a href={`/players/${player.id}`}>
              <strong>{player.name}</strong>
              <span>{player.ranked} ranked · {player.pro} pro</span>
              <ChevronRight size={17} aria-hidden="true"/>
            </a>
          </li>)}
        </ul>
      </div>}
    </div>
  </main>;
}
