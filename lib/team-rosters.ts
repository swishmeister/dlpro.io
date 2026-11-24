import scrims from './data/scrims.json';
import {primaryAccount} from './player-accounts';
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
for (const {name, players} of currentRosters.values()) {
  for (const {accountId} of players) {
    if (!accountId) continue;
    const account = primaryAccount(accountId);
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
