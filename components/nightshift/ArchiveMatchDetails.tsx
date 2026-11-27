'use client';
import {useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {inventoryAt} from '@/lib/deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor} from '@/lib/match-leaders.mjs';
import {primaryPlayerName} from '@/lib/player-accounts';
import PlayerDetailView from './PlayerDetailView';
import RankedMatchStats from './RankedMatchStats';
type M=any;type P=any;
const clock=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const teamName=(m:M,t:number)=>m.event.teamNames?.[t]||(t===0?'The Amber Hand':'The Sapphire Flame');
export function PlayerDetails({match, initialSlot, onClose, onBack}: {
  match: M; initialSlot: number; onClose: () => void; onBack?: () => void;
}) {
  const [slot, setSlot] = useState(initialSlot);
  const player = match.players.find((entry: P) => entry.slot === slot) || match.players[0];
  const name = primaryPlayerName(player.accountId, player.name);
  const {event, duration} = match;
  const scrim = event.kind === 'scrim';

  return <PlayerDetailView
    matchId={match.id}
    player={{...player, name, kda: [player.kills, player.deaths, player.assists]}}
    leadingStats={leadingStatsFor(player, getMatchStatLeaders(match.players))}
    eyebrow={[teamName(match, player.team), event.name, event.kind ? null : event.region].filter(Boolean).join(' · ')}
    subtitle={scrim ? `Match #${match.id}` : `${event.stage} · Game ${event.game || 1} · Match #${match.id}`}
    duration={duration} items={player.purchases.filter((item: {type: string}) => item.type === 'upgrade')}
    inventoryAt={time => inventoryAt(player, time)} abilities={player.abilities} steps={player.abilityEvents}
    telemetry={player} playerSelection={{slot: player.slot,
      options: match.players.map((entry: P) => ({...entry, name: primaryPlayerName(entry.accountId, entry.name)})), onSelect: setSlot}}
    onClose={onClose} onBack={onBack}/>;
}

export function Scoreboard({match, onPlayer}: {match: M; onPlayer: (slot: number) => void}) {
  const {event, winner, duration} = match;
  const scrim = event.kind === 'scrim';
  const context = scrim ? `Match #${match.id}` : [event.kind ? null : event.region, event.stage, `· Game ${event.game || 1}`].filter(Boolean).join(' ');
  // Same team scoreboard as the ranked "Match stats" tab; selecting a player opens their detailed stats.
  const scoreboard = {
    winner: winner ?? null,
    players: match.players.map((player: P) => ({
      ...player,
      objectiveDamage: player.objectiveDamage ?? null,
      healing: player.healing ?? null,
      items: player.purchases ? inventoryAt(player, duration) : undefined,
    })),
  };

  return <div className="match-overview">
    <header className="overview-heading archive-scoreboard-heading">
      <h3 className="eyebrow">{event.name} · {context}</h3>
    </header>
    <RankedMatchStats scoreboard={scoreboard} teamNames={[teamName(match, 0), teamName(match, 1)]} onPlayer={onPlayer}/>
    <div className="overview-footer">
      <span>#{match.id} · {clock(duration)} · {winner == null ? 'No scored winner' : teamName(match, winner) + ' victory'}</span>
      <div className="match-source-links">
        {event.liquipedia?.vod && <a href={event.liquipedia.vod} target="_blank" rel="noreferrer">Watch game <ExternalLink size={13}/></a>}
        <a href={event.sourceUrl} target="_blank" rel="noreferrer">{event.liquipedia ? 'Liquipedia bracket' : 'Match source'} <ExternalLink size={13}/></a>
      </div>
    </div>
  </div>;
}
