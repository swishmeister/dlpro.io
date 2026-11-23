'use client';
import {useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {getTopObjectiveDamage, inventoryAt} from '@/lib/deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor} from '@/lib/match-leaders.mjs';
import MatchCard from './MatchCard';
import PlayerDetailView from './PlayerDetailView';
type M=any;type P=any;
const clock=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const teamName=(m:M,t:number)=>m.event.teamNames?.[t]||(t===0?'The Amber Hand':'The Sapphire Flame');
export function PlayerDetails({match, initialSlot, onClose, onBack}: {
  match: M; initialSlot: number; onClose: () => void; onBack?: () => void;
}) {
  const [slot, setSlot] = useState(initialSlot);
  const player = match.players.find((entry: P) => entry.slot === slot) || match.players[0];
  const {event, duration} = match;

  return <PlayerDetailView
    matchId={match.id}
    player={{...player, kda: [player.kills, player.deaths, player.assists]}}
    eyebrow={`${teamName(match, player.team)} · ${event.name} · ${event.region}`}
    subtitle={`${event.stage} · Game ${event.game || 1} · Match #${match.id}`}
    duration={duration} items={player.purchases.filter((item: {type: string}) => item.type === 'upgrade')}
    inventoryAt={time => inventoryAt(player, time)} abilities={player.abilities} steps={player.abilityEvents}
    telemetry={player} playerSelection={{slot: player.slot, options: match.players, onSelect: setSlot}}
    onClose={onClose} onBack={onBack}/>;
}

export function Scoreboard({match, onPlayer}: {match: M; onPlayer: (slot: number) => void}) {
  const {event, winner, duration} = match;
  const topObjectiveDamage = getTopObjectiveDamage(match.players.map((player: P) => player.objectiveDamage));
  const leaders = getMatchStatLeaders(match.players);
  const playedAt = match.startTime ? new Date(match.startTime * 1000).toISOString() : undefined;
  const details = {
    kind: 'pro' as const,
    event: event.name,
    context: `${event.region} ${event.stage} · Game ${event.game || 1}`,
  };

  return <div className="match-overview">
    <div className="overview-heading">
      <div><span className="eyebrow">{event.name} · {details.context}</span><h3>{teamName(match, 0)} vs {teamName(match, 1)}</h3></div>
      <span className="muted">Select a player for builds and detailed stats</span>
    </div>
    <div className="archive-match-teams">
      {[0, 1].map(team => <section key={team} aria-labelledby={`match-team-${team}`}>
        <h4 className="archive-match-team" id={`match-team-${team}`}>
          <span className={team === 0 ? 'amber' : 'blue'}>{teamName(match, team)}</span>
          {winner === team && <span className="archive-match-victory">Victory</span>}
        </h4>
        <div className="match-card-list">
          {match.players.filter((player: P) => player.team === team).map((player: P) =>
            <MatchCard key={player.slot} compact
              matchId={match.id} buildHistory={player.purchases && {
                items: player.purchases.filter((item: {type: string}) => item.type === 'upgrade'), steps: player.abilityEvents,
              }}
              hero={{id: player.heroId, name: player.hero, image: player.image}}
              player={player.name} accountId={player.accountId} mvp={player.mvp}
              won={winner == null ? null : winner === team} duration={duration} playedAt={playedAt}
              kda={[player.kills, player.deaths, player.assists]} netWorth={player.netWorth} heroDamage={player.damage}
              objectiveDamage={player.objectiveDamage ?? null} topObjectiveDamage={topObjectiveDamage}
              leadingStats={leadingStatsFor(player, leaders)} healing={player.healing ?? null}
              items={player.purchases && inventoryAt(player, duration)} details={details}
              onOpen={() => onPlayer(player.slot)}/>)}
        </div>
      </section>)}
    </div>
    <div className="overview-footer">
      <span>#{match.id} · {clock(duration)} · {winner == null ? 'No scored winner' : teamName(match, winner) + ' victory'}</span>
      <div className="match-source-links">
        {event.liquipedia?.vod && <a href={event.liquipedia.vod} target="_blank" rel="noreferrer">Watch game <ExternalLink size={13}/></a>}
        <a href={event.sourceUrl} target="_blank" rel="noreferrer">{event.liquipedia ? 'Liquipedia bracket' : 'Match source'} <ExternalLink size={13}/></a>
      </div>
    </div>
  </div>;
}
