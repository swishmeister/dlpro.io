'use client';
import {useState} from 'react';
import {ExternalLink} from 'lucide-react';
import {getTopObjectiveDamage, inventoryAt} from '@/lib/deadlock.mjs';
import {getMatchStatLeaders, leadingStatsFor} from '@/lib/match-leaders.mjs';
import {primaryPlayerName} from '@/lib/player-accounts';
import {TeamName} from './TeamIdentity';
import MatchCard from './MatchCard';
import PlayerDetailView from './PlayerDetailView';
type M=any;type P=any;
const clock=(s:number)=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const teamName=(m:M,t:number)=>m.event.teamNames?.[t]||(t===0?'The Amber Hand':'The Sapphire Flame');
const statLabels = ['K / D / A', 'Net worth', 'Hero dmg', 'Obj dmg', 'Healing'];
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
  const topObjectiveDamage = getTopObjectiveDamage(match.players.map((player: P) => player.objectiveDamage));
  const leaders = getMatchStatLeaders(match.players);
  const playedAt = match.startTime ? new Date(match.startTime * 1000).toISOString() : undefined;
  const scrim = event.kind === 'scrim';
  const details = {
    kind: scrim ? 'scrim' as const : 'pro' as const,
    event: event.name,
    context: scrim ? `Match #${match.id}` : [event.kind ? null : event.region, event.stage, `· Game ${event.game || 1}`].filter(Boolean).join(' '),
  };

  return <div className="match-overview">
    <header className="overview-heading archive-scoreboard-heading">
      <h3 className="eyebrow">{event.name} · {details.context}</h3>
    </header>
    <div className="archive-match-teams">
      {[0, 1].map(team => <section className="archive-match-side" key={team} aria-labelledby={`match-team-${team}`}>
        <h4 className="archive-match-team" id={`match-team-${team}`}>
          <span className={team === 0 ? 'amber' : 'blue'}><TeamName name={teamName(match, team)} logo/></span>
          {winner === team && <span className="archive-match-victory">Victory</span>}
        </h4>
        <div className="archive-team-legend">
          <ol className="archive-stat-legend" aria-label={`${teamName(match, team)} player stats in display order`}>
            {statLabels.map(label => <li key={label}>{label}</li>)}
          </ol>
        </div>
        <div className="match-card-list">
          {match.players.filter((player: P) => player.team === team).map((player: P) =>
            <MatchCard key={player.slot} compact
              matchId={match.id} buildHistory={player.purchases && {
                items: player.purchases.filter((item: {type: string}) => item.type === 'upgrade'), steps: player.abilityEvents,
              }}
              hero={{id: player.heroId, name: player.hero, image: player.image}}
              player={primaryPlayerName(player.accountId, player.name)} accountId={player.accountId} mvp={player.mvp}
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
