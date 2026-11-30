'use client';

import {useEffect, useRef, useState} from 'react';
import {inventoryAt} from '@/lib/deadlock.mjs';
import {rankedInventoryAt, type RankedMatch, type RankedMatchDetails, type RankedScoreboard, type RankedScoreboardPlayer, type RankedTelemetry} from '@/lib/ranked';
import {type Ability, type AbilityStep} from './AbilityGrid';
import type {ShopItem} from './ItemTimeline';
import PlayerDetailTabs, {type RankedDetailTab} from './PlayerDetailTabs';
import {BuildExplorer} from './PlayerDetailView';
import RankedMatchStats from './RankedMatchStats';
import SourceChart from './SourceChart';

export type MatchDetailSource =
  | {kind: 'ranked'; match: RankedMatch}
  | {kind: 'pro'; matchId: string; url: string; accountId: number; teamNames: [string, string]; duration: number};

type ArchivedPlayer = RankedScoreboardPlayer & RankedTelemetry & {
  heroId: number;
  purchases: (ShopItem & {type: string})[];
  abilities: Ability[];
  abilityEvents: AbilityStep[];
};

type InlineData = {
  scoreboard: RankedScoreboard;
  telemetry?: RankedTelemetry;
  archivedPlayer?: ArchivedPlayer;
};
type Load = {status: 'loading'} | {status: 'ready'; data: InlineData}
  | {status: 'error'; message: string};

export default function InlineMatchScoreboard({source, onReady}: {source: MatchDetailSource; onReady: () => void}) {
  const ranked = source.kind === 'ranked' ? source.match : undefined;
  const accountId = source.kind === 'ranked' ? source.match.accountId : source.accountId;
  const duration = source.kind === 'ranked' ? source.match.build.duration : source.duration;
  const url = source.kind === 'ranked' ? `/api/ranked/${source.match.matchId}?view=match` : source.url;
  const [load, setLoad] = useState<Load>({status: 'loading'});
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<RankedDetailTab>('Match Stats');
  const [at, setAt] = useState(duration);
  const centeredOnLoad = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchDetails() {
      try {
        const response = await fetch(url, {signal: controller.signal, cache: source.kind === 'ranked' ? 'no-cache' : 'default'});
        if (!response.ok) {
          const body = await response.json().catch(() => null) as {error?: string} | null;
          throw new Error(body?.error ?? 'Could not load the match.');
        }
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (source.kind === 'ranked') {
          const {scoreboard, timelines} = body as RankedMatchDetails;
          if (!Array.isArray(scoreboard?.players)) throw new Error('Player stats are unavailable.');
          setLoad({status: 'ready', data: {scoreboard, telemetry: timelines?.[accountId]}});
        } else {
          const {players, winner} = body as {players: ArchivedPlayer[]; winner: number | null};
          if (!Array.isArray(players)) throw new Error('Player stats are unavailable.');
          const archivedPlayer = players.find(player => player.accountId === accountId);
          const scoreboard = {winner, players: players.map(player => ({
            ...player, items: inventoryAt(player, duration),
          }))};
          setLoad({status: 'ready', data: {scoreboard, telemetry: archivedPlayer, archivedPlayer}});
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoad({status: 'error', message: error instanceof Error ? error.message : 'Could not load the match.'});
      }
    }
    void fetchDetails();
    return () => controller.abort();
  }, [url, source.kind, accountId, duration, attempt]);

  useEffect(() => {
    if (load.status !== 'ready' || centeredOnLoad.current) return;
    centeredOnLoad.current = true;
    if (tab === 'Match Stats') onReady();
  }, [load.status, tab, onReady]);

  const data = load.status === 'ready' ? load.data : undefined;
  const archivedPlayer = data?.archivedPlayer;
  const status = load.status === 'ready' ? null : <div className="match-inline-status" data-loading={load.status === 'loading'}>
    <p role="status">{load.status === 'error' ? load.message : 'Loading match details…'}</p>
    {load.status === 'error' && <button className="secondary" type="button" onClick={() => {
      setLoad({status: 'loading'});
      setAttempt(current => current + 1);
    }}>Retry</button>}
  </div>;

  return <>
    <PlayerDetailTabs tab={tab} onChange={setTab} includeMatchStats/>
    <div className="match-inline-body">
      {tab === 'Match Stats' ? (data
        ? <RankedMatchStats scoreboard={data.scoreboard} accountId={accountId} matchId={ranked?.matchId}
          teamNames={source.kind === 'pro' ? source.teamNames : undefined} showMvp={source.kind !== 'ranked'}/>
        : status)
        : tab === 'Build & abilities' ? (ranked
          ? <BuildExplorer duration={duration} items={ranked.build.items} inventoryAt={time => rankedInventoryAt(ranked, time)}
            build={{matchId: ranked.matchId, heroId: ranked.hero.id, heroName: ranked.hero.name, playerName: ranked.player}}
            abilities={ranked.build.abilities} steps={ranked.build.skills} at={at} onTimeChange={setAt}/>
          : archivedPlayer && source.kind === 'pro'
            ? <BuildExplorer duration={duration} items={archivedPlayer.purchases.filter(item => item.type === 'upgrade')}
              build={{matchId: source.matchId, heroId: archivedPlayer.heroId, heroName: archivedPlayer.hero, playerName: archivedPlayer.name}}
              inventoryAt={time => inventoryAt(archivedPlayer, time)} abilities={archivedPlayer.abilities}
              steps={archivedPlayer.abilityEvents} at={at} onTimeChange={setAt}/>
            : status ?? <p className="empty-state">This player's build is unavailable.</p>)
          : data?.telemetry
            ? <SourceChart key={tab} player={data.telemetry} kind={tab === 'Damage by type' ? 'damage' : 'souls'} duration={duration}/>
            : status ?? <p className="empty-state">Timeline samples are unavailable for this player.</p>}
    </div>
  </>;
}
