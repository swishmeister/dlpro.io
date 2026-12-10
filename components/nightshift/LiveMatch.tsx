'use client';

import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import type {LiveGame, LiveTeam} from '@/lib/live-match';
import {
  assignSides, deadlockApi, formatClock, gameClock, gameTeams, liveQueryUrl, playerQuery, rulesQuery, sseParser, teamColor, teamTotals,
} from '@/lib/live-stats.mjs';
import {previewSpeed, startPreview} from '@/lib/live-preview.mjs';
import {TeamLogo} from './TeamIdentity';

export type Player = {
  tick: number; name: string; team: number; steamId: string | number | null; hero: number; level: number;
  kills: number; deaths: number; assists: number; souls: number; lastHits: number; denies: number;
  damage: number; objective: number; healing: number;
  /** The items held now, raw from the broadcast: decode with itemIds. */
  upgrades?: unknown;
};
export type Rules = {tick: number; start: number | null; pausedTicks: number | null; paused: boolean | null; winner: number | null};
export type Hero = {name: string; image: string};
export type Phase = 'waiting' | 'connecting' | 'live' | 'ended' | 'failed';

/** How often the page asks the site whether the watcher has seen a (new) game for this series. */
export const pollSeconds = 30;
/** How often a live game's scoreboard updates. The broadcast stays connected in between (reconnecting
    would spend the Deadlock API's per-visitor query limit), and the clock keeps counting. */
export const refreshSeconds = 30;
const number = new Intl.NumberFormat('en-US');
const compact = (value: number) => value >= 10_000 ? `${(value / 1000).toFixed(1)}k` : number.format(value);

/** Streams one live query's rows until the broadcast ends or the signal aborts. */
async function streamRows(url: string, signal: AbortSignal, onRow: (row: unknown) => void, onStatus: (event: string, data: string) => void) {
  const response = await fetch(url, {signal, headers: {Accept: 'text/event-stream'}});
  if (!response.ok || !response.body) throw new Error(`The live feed answered ${response.status}.`);
  const decoder = new TextDecoder();
  let ended = false;
  const feed = sseParser((event: string, data: string) => {
    if (event === 'message') onRow(JSON.parse(data));
    else {
      if (event === 'end') ended = true;
      onStatus(event, data);
    }
  });
  const reader = response.body.getReader();
  while (!ended) {
    const {done, value} = await reader.read();
    if (done) break;
    feed(decoder.decode(value, {stream: true}));
  }
}

/** A broadcast URL for a match, spectating it through the Deadlock API from this browser. */
async function spectate(matchId: number): Promise<LiveGame> {
  const response = await fetch(`${deadlockApi}/v1/matches/${matchId}/live/url`);
  if (!response.ok) {
    throw new Error(response.status === 429 ? 'The Deadlock API is rate-limiting live lookups. Try again in a few minutes.'
      : `The Deadlock API couldn't open match ${matchId} (${response.status}). Is it still being played?`);
  }
  const body = await response.json() as {broadcast_url: string};
  return {matchId, broadcastUrl: body.broadcast_url, seenAt: Math.floor(Date.now() / 1000)};
}

/** The game a series is on, as the stream watcher last reported it: asked for now and every pollSeconds
    while enabled (a new game replaces the old). */
export function useSeriesGame(seriesId: string, initialGame: LiveGame | null, enabled: boolean) {
  const [game, setGame] = useState<LiveGame | null>(initialGame);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const check = async () => {
      const response = await fetch(`/api/live?series=${encodeURIComponent(seriesId)}`, {cache: 'no-store'}).catch(() => null);
      const body = response?.ok ? await response.json() as {game: LiveGame | null} : null;
      if (!stop && body?.game) setGame(current => current?.matchId === body.game!.matchId && current.broadcastUrl ? current : body.game);
    };
    check();
    const timer = setInterval(check, pollSeconds * 1000);
    return () => { stop = true; clearInterval(timer); };
  }, [seriesId, enabled]);
  return game;
}

export default function LiveMatch({seriesId, teams, heroes, initialGame, manualMatch, complete, preview = false}: {
  seriesId: string; teams: LiveTeam[]; heroes: Record<string, Hero>;
  initialGame: LiveGame | null; manualMatch: number | null; complete: boolean;
  /** Play a simulated game instead of following the broadcast. */
  preview?: boolean;
}) {
  const [manual, setManual] = useState<number | null>(manualMatch);
  const [manualGame, setManualGame] = useState<LiveGame | null>(null);
  const [failure, setFailure] = useState('');
  const [draft, setDraft] = useState('');
  const reported = useSeriesGame(seriesId, initialGame, manual === null && !complete && !preview);
  const game = manual === null ? reported : manualGame;

  // A match ID entered by hand (or given as ?match=): spectate it from this browser.
  useEffect(() => {
    if (manual === null) return;
    let stop = false;
    spectate(manual).then(found => { if (!stop) setManualGame(found); }, error => { if (!stop) setFailure(error.message); });
    return () => { stop = true; };
  }, [manual]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = Number(draft.trim());
    if (!Number.isSafeInteger(id) || id <= 0) return;
    setFailure('');
    setManualGame(null);
    setManual(id);
  };
  const manualForm = <form className="live-manual" onSubmit={submit}>
    <label htmlFor="live-match-id">Have the match ID? It shows as &quot;MATCH:&quot; in the corner of the spectator view.</label>
    <span>
      <input id="live-match-id" inputMode="numeric" placeholder="e.g. 151593353" value={draft} onChange={event => setDraft(event.target.value)}/>
      <button type="submit">Follow</button>
    </span>
  </form>;

  if (preview) return <LiveFeed key="preview" game={{matchId: 0, broadcastUrl: null, seenAt: 0}} preview={seriesId}
    teams={teams} heroes={heroes} manualForm={null}/>;
  if (game) return <LiveFeed key={game.matchId} game={game} teams={teams} heroes={heroes} manualForm={manualForm}/>;
  return <section className="live-board" aria-label="Live stats">
    <div className="live-waiting">
      {failure ? <p>{failure}</p> : manual !== null ? <p>Opening match {manual}…</p> : complete
        ? <p>This series is over. Its games are in the match archive once the next refresh picks them up.</p>
        : <p>Waiting for a game to start. This page checks every {pollSeconds} seconds and
          switches to the live scoreboard on its own once the game&apos;s match ID is read off the stream.</p>}
      {manualForm}
    </div>
  </section>;
}

/**
 * One game's stats, streamed from its broadcast (or, given a preview seed, a simulated game). Holds one
 * game: key the component that calls it by match, so a new game starts fresh.
 */
export function useLiveFeed(game: LiveGame, teams: LiveTeam[], heroIds: number[], preview?: string,
  /** Items the simulated game's players can buy. */
  items?: {id: number; cost: number}[]) {
  const [phase, setPhase] = useState<Phase>('connecting');
  const [message, setMessage] = useState('Connecting to the game broadcast…');
  const [players, setPlayers] = useState<Player[]>([]);
  const [rules, setRules] = useState<Rules | null>(null);
  const [tick, setTick] = useState(0);
  const [seconds, setSeconds] = useState<number | null>(null);
  // Rows stream in continuously; they gather here and the scoreboard takes a snapshot every refreshSeconds.
  const rows = useRef(new Map<string, Player>());
  const latestRules = useRef<Rules | null>(null);
  // The last snapshot's game time and when it was taken, so the clock runs on between snapshots.
  const shown = useRef<{seconds: number | null; at: number; running: boolean}>({seconds: null, at: 0, running: false});
  const speed = preview === undefined ? 1 : previewSpeed;

  /** Shows what has arrived: the players, the clock and, once the game is decided, the result. */
  const snapshot = useRef((list: Player[], latest: Rules | null, final = false) => {
    if (!list.length) return;
    const at = Math.max(...list.map(player => player.tick), latest?.tick ?? 0);
    const clock = gameClock(at, latest);
    shown.current = {seconds: clock, at: Date.now(), running: !final && !latest?.paused && !latest?.winner};
    setPlayers(list);
    setRules(latest);
    setTick(at);
    setSeconds(clock);
    setPhase(current => current === 'connecting' ? 'live' : current);
  });

  // The clock keeps counting between snapshots (game time stops while paused and once it ends).
  useEffect(() => {
    const timer = setInterval(() => {
      const {seconds: base, at, running} = shown.current;
      if (running && base !== null) setSeconds(base + (Date.now() - at) / 1000 * speed);
    }, 1000);
    return () => clearInterval(timer);
  }, [speed]);

  const {matchId, broadcastUrl} = game;
  useEffect(() => {
    if (preview === undefined) return;
    let last = 0;
    return startPreview({
      seed: preview, teams, heroIds, items,
      onUpdate: (list: object[], state: object) => {
        const latest = state as Rules;
        // The first update shows at once, then one every refreshSeconds, and the result as soon as it's in.
        if (last && Date.now() - last < refreshSeconds * 1000 && !latest.winner) return;
        last = Date.now();
        snapshot.current(list as Player[], latest);
      },
      onEnd: () => setPhase('ended'),
    });
    // The roster and heroes don't change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);
  useEffect(() => {
    if (preview !== undefined) return;
    const controller = new AbortController();
    const show = (final = false) => snapshot.current([...rows.current.values()], latestRules.current, final);
    const onStatus = (event: string, data: string) => {
      if (event === 'status') setMessage(JSON.parse(data).message ?? '');
      if (event === 'error') {
        setPhase('failed');
        setMessage(`The live feed stopped: ${JSON.parse(data).error ?? data}`);
      }
      if (event === 'end') {
        show(true);
        setPhase(current => current === 'failed' ? current : 'ended');
      }
    };
    // The first rows show as soon as they arrive; after that, a snapshot every refreshSeconds.
    const first = setInterval(() => {
      if (!rows.current.size) return;
      show();
      clearInterval(first);
    }, 1000);
    const refresh = setInterval(() => show(), refreshSeconds * 1000);
    (async () => {
      const url = broadcastUrl ?? (await spectate(matchId)).broadcastUrl!;
      await Promise.all([
        streamRows(liveQueryUrl(playerQuery, url), controller.signal, row => {
          const player = row as Player;
          rows.current.set(String(player.steamId ?? player.name), player);
        }, onStatus),
        streamRows(liveQueryUrl(rulesQuery, url), controller.signal, row => {
          const latest = row as Rules;
          // A winner shows straight away rather than at the next snapshot.
          const decided = latest.winner && !latestRules.current?.winner;
          latestRules.current = latest;
          if (decided) show(true);
        }, () => {}),
      ]);
    })().catch(error => {
      if (controller.signal.aborted) return;
      setPhase('failed');
      setMessage(error instanceof Error ? error.message : 'The live feed stopped.');
    });
    return () => { controller.abort(); clearInterval(first); clearInterval(refresh); };
  }, [matchId, broadcastUrl, preview]);
  return {phase, message, players, rules, tick, seconds};
}

/** One game's scoreboard, streamed from its broadcast. Keyed by match, so a new game starts fresh. */
function LiveFeed({game, teams, heroes, manualForm, preview}: {
  game: LiveGame; teams: LiveTeam[]; heroes: Record<string, Hero>; manualForm: ReactNode;
  /** A seed: play a simulated game instead of the broadcast. */
  preview?: string;
}) {
  const {phase, message, players, rules, seconds: clock} = useLiveFeed(game, teams, Object.keys(heroes).map(Number), preview);

  const sides = assignSides(players, teams);
  const winner = rules?.winner && gameTeams.includes(rules.winner) ? rules.winner : null;
  const teamName = (team: number) => sides[team as 2 | 3] !== null ? teams[sides[team as 2 | 3]!].name : teamColor(team);
  // List the series' first team first, as the header does.
  const order = sides[3] === 0 ? [3, 2] : [2, 3];
  const totals = Object.fromEntries(gameTeams.map(team => [team, teamTotals(players, team)])) as Record<number, ReturnType<typeof teamTotals>>;
  const lead = totals[order[0]].souls - totals[order[1]].souls;
  const share = totals[order[0]].souls + totals[order[1]].souls ? totals[order[0]].souls / (totals[order[0]].souls + totals[order[1]].souls) : .5;

  return <section className="live-board" aria-label="Live stats" data-phase={phase}>
    <div className="live-status">
      {phase === 'live' && <span className="upcoming-live">Live</span>}
      {phase === 'ended' && <span className="event-status">Final</span>}
      <strong className="live-clock" aria-label="Game time">{rules?.paused ? 'Paused' : formatClock(clock)}</strong>
      <span className="live-match-id">{preview === undefined ? `Match ${game.matchId}` : 'Simulated game'}</span>
      {phase !== 'live' && message && <span className="live-message" role="status">{phase === 'ended' && winner ? `${teamName(winner)} won.` : message}</span>}
    </div>
    {players.length > 0 && <>
      <div className="live-lead" aria-label={`Soul lead: ${lead === 0 ? 'even' : `${teamName(lead > 0 ? order[0] : order[1])} by ${number.format(Math.abs(lead))}`}`}>
        {order.map((team, index) => <span key={team} className="live-lead-team" data-team={teamColor(team).toLowerCase()} data-index={index}>
          <TeamLogo team={teamName(team)}/><b>{teamName(team)}</b>
          <span className="live-lead-kills">{totals[team].kills} kills</span>
          <span className="live-lead-souls">{number.format(totals[team].souls)}</span>
        </span>)}
        <span className="live-lead-bar" aria-hidden="true"><i style={{width: `${share * 100}%`}}/></span>
        <span className="live-lead-diff">{lead === 0 ? 'Even' : `${teamName(lead > 0 ? order[0] : order[1])} +${number.format(Math.abs(lead))}`}</span>
      </div>
      <div className="live-teams">
        {order.map(team => <table key={team} className="live-table" data-team={teamColor(team).toLowerCase()} data-won={winner === team || undefined}>
          <caption>{teamName(team)} <small>{teamColor(team)}</small></caption>
          <thead><tr>
            <th scope="col">Player</th><th scope="col" title="Level">Lvl</th><th scope="col">K / D / A</th><th scope="col">Souls</th>
            <th scope="col" title="Last hits / denies">LH / DN</th><th scope="col" title="Hero damage">Dmg</th>
            <th scope="col" title="Objective damage">Obj</th><th scope="col" title="Hero healing">Heal</th>
          </tr></thead>
          <tbody>{players.filter(player => player.team === team).sort((a, b) => b.souls - a.souls).map(player => {
            const hero = heroes[player.hero];
            return <tr key={String(player.steamId ?? player.name)}>
              <th scope="row"><span className="live-player">
                {hero ? <img src={hero.image} alt={hero.name} title={hero.name} loading="lazy"/> : <span className="live-hero-blank" aria-hidden="true"/>}
                <span>{player.name}<small>{hero?.name ?? ''}</small></span>
              </span></th>
              <td>{player.level}</td>
              <td className="live-kda">{player.kills} / <span>{player.deaths}</span> / {player.assists}</td>
              <td className="live-souls">{number.format(player.souls)}</td>
              <td>{player.lastHits} / {player.denies}</td>
              <td>{compact(player.damage)}</td>
              <td>{compact(player.objective)}</td>
              <td>{compact(player.healing)}</td>
            </tr>;
          })}</tbody>
        </table>)}
      </div>
    </>}
    {phase === 'failed' && manualForm}
  </section>;
}
