import scrims from './data/scrims.json';
import {primaryAccount, primaryPlayerName} from './player-accounts';
import {teamBrand, teamDirectory, teamSlug} from './team-brand';

type RosterPlayer = {name: string; accountId?: number};
const currentRosters = new Map<string, {name: string; players: RosterPlayer[]}>();

for (const team of scrims.teams) {
  currentRosters.set(teamSlug(team.name), {name: teamBrand(team.name)?.name ?? team.name, players: team.players});
}
for (const team of teamDirectory) {
  if (team.roster) currentRosters.set(team.slug, {name: team.name, players: team.roster});
}

const teamsByPlayer = new Map<number, string | null>();
for (const roster of currentRosters.values()) {
  const {name, players} = roster;
  const members = new Map<number | string, RosterPlayer>();
  for (const player of players) {
    const account = player.accountId ? primaryAccount(player.accountId) : undefined;
    const key = account ?? player.name;
    if (!members.has(key) || player.accountId === account) {
      members.set(key, {...player, name: primaryPlayerName(player.accountId, player.name), accountId: account});
    }
  }
  roster.players = [...members.values()];
  for (const {accountId: account} of roster.players) {
    if (!account) continue;
    const existing = teamsByPlayer.get(account);
    teamsByPlayer.set(account, existing === undefined || existing === name ? name : null);
  }
}

export function currentRoster(team: string) {
  return currentRosters.get(teamSlug(team))?.players ?? [];
}

export function currentPlayerTeam(accountId: number) {
  return teamsByPlayer.get(primaryAccount(accountId)) ?? null;
}
