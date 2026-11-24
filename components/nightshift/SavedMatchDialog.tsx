'use client';

import {useEffect, useState, type ComponentProps} from 'react';
import {X} from 'lucide-react';
import {PlayerDetails, Scoreboard} from './ArchiveMatchDetails';
import Dialog from './Dialog';

export type SavedMatch = {
  url: string;
  kind: 'official' | 'scrim';
  event?: object;
  teams?: (string | null)[];
  winner?: string;
};

type MatchDetails = ComponentProps<typeof Scoreboard>['match'];

export default function SavedMatchDialog({match, onClose, layered = false}: {match: SavedMatch; onClose: () => void; layered?: boolean}) {
  const [detail, setDetail] = useState<MatchDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [playerSlot, setPlayerSlot] = useState<number | null>(null);
  const label = match.kind === 'scrim' ? 'Scrim details' : 'Match details';

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(match.url, {signal: controller.signal});
        if (!response.ok) throw new Error('Saved match details are unavailable.');
        const result = await response.json();
        if (!result || typeof result !== 'object' || !('players' in result) || !Array.isArray(result.players) ||
            !('event' in result) || !result.event || typeof result.event !== 'object') {
          throw new Error('Match details could not be loaded.');
        }
        if (controller.signal.aborted) return;
        const event = {...result.event, ...match.event};
        if (match.teams) {
          const teams = match.winner && 'winner' in result && Number.isInteger(result.winner)
            ? [0, 1].map(side => side === result.winner ? match.winner : match.teams?.find(team => team !== match.winner))
            : match.teams;
          Object.assign(event, {teamNames: Object.fromEntries(teams.map((team, i) => [i, team ?? 'Opponents']))});
        }
        setDetail({...result, event});
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to load this match.');
      }
    }
    void load();
    return () => controller.abort();
  }, [match, retry]);

  return <>
    <Dialog label={label} className="match-detail-dialog" layered={layered} onClose={onClose}>
      <div className="match-dialog-nav">
        <button className="secondary" type="button" onClick={onClose}>{layered ? 'Back to series' : 'Back to matches'}</button>
        <button className="icon-button" type="button" aria-label={`Close ${label.toLowerCase()}`} onClick={onClose}><X size={22}/></button>
      </div>
      {detail ? <Scoreboard match={detail} onPlayer={setPlayerSlot}/> : <div className="load-state" role="status">
        {error ? <>{error}<button type="button" onClick={() => {
          setError(null);
          setRetry(attempt => attempt + 1);
        }}>Try again</button></> : 'Loading match details…'}
      </div>}
    </Dialog>
    {detail && playerSlot !== null && <Dialog label="Player match details" layered wide onClose={() => setPlayerSlot(null)}>
      <PlayerDetails match={detail} initialSlot={playerSlot} onClose={() => setPlayerSlot(null)} onBack={() => setPlayerSlot(null)}/>
    </Dialog>}
  </>;
}
