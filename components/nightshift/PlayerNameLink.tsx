import events from '@/lib/data/events.json';
import scrims from '@/lib/data/scrims.json';
import scrimPlayers from '@/lib/data/scrim-players.json';
import type {MouseEventHandler} from 'react';

const trackedAccounts = new Set([
  ...events.flatMap(match => match.players.map(player => player.accountId)),
  ...scrims.teams.flatMap(team => team.players.map(player => player.accountId)),
  ...Object.keys(scrimPlayers).map(Number),
]);

export default function PlayerNameLink({accountId, name, className, onClick}: {
  accountId?: number | null;
  name: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  if (!accountId || !trackedAccounts.has(accountId)) return <span className={className} title={name}>{name}</span>;
  return <a href={`/players/${accountId}`} className={`player-profile-link ${className ?? ''}`} title={name} onClick={onClick}>{name}</a>;
}
