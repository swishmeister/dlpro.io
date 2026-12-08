import events from '@/lib/data/events.json';
import scrims from '@/lib/data/scrims.json';
import scrimPlayers from '@/lib/data/scrim-players.json';
import {primaryAccount, primaryPlayerName} from '@/lib/player-accounts';
import type {MouseEventHandler} from 'react';

const trackedAccounts = new Set([
  ...events.flatMap(match => match.players.map(player => player.accountId)),
  ...scrims.teams.flatMap(team => team.players.map(player => player.accountId)),
  ...Object.keys(scrimPlayers).map(Number),
].flatMap(account => account ? [primaryAccount(account)] : []));

/** The player's profile address, or null when they have no profile here. */
export function playerProfileHref(accountId?: number | null) {
  const account = accountId ? primaryAccount(accountId) : null;
  return account && trackedAccounts.has(account) ? `/players/${account}` : null;
}

export default function PlayerNameLink({accountId, name, className, onClick}: {
  accountId?: number | null;
  name: string;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const displayName = primaryPlayerName(accountId, name);
  const account = accountId ? primaryAccount(accountId) : null;
  if (!account || !trackedAccounts.has(account)) return <span className={className} title={displayName}>{displayName}</span>;
  return <a href={`/players/${account}`} className={`player-profile-link ${className ?? ''}`} title={displayName} onClick={onClick}>{displayName}</a>;
}
