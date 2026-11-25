import snapshot from './data/player-nationalities.json';
import {primaryAccount} from './player-accounts';

export type PlayerNationality = {countries: string[]; sourceUrl: string};

const accounts = new Map(Object.entries(snapshot.accounts));
const unlinkedRosterPlayers: Readonly<Partial<Record<string, Readonly<Partial<Record<string, PlayerNationality>>>>>> =
  snapshot.unlinkedRosterPlayers;

export function playerNationality(accountId?: number) {
  return accountId ? accounts.get(String(primaryAccount(accountId))) : undefined;
}

export function rosterNationality(teamSlug: string, player: {accountId?: number; name: string}) {
  return playerNationality(player.accountId) ?? unlinkedRosterPlayers[teamSlug]?.[player.name];
}
