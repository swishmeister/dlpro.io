import ranks from './data/player-ranks.json';
import ranked from './data/ranked.json';
import {primaryAccount} from './player-accounts';

type AccountRank = {badge: number; tier: number; subrank: number; lastMatch: string | null};
const data = ranks as {
  updatedAt: string;
  tiers: {tier: number; name: string; color: string}[];
  accounts: Record<string, AccountRank>;
};

export type PlayerRank = {tier: number; subrank: number; name: string; color: string; emblem: string};

/* Every tracked account belonging to a profile (players can have alternate accounts). */
const accountsByProfile = new Map<number, number[]>();
for (const {id} of (ranked as {roster: {id: number}[]}).roster) {
  const profile = primaryAccount(id);
  accountsByProfile.set(profile, [...accountsByProfile.get(profile) ?? [], id]);
}

/* A profile's matchmaking rank comes from its most recently played account. */
export function playerRank(profileId: number): PlayerRank | undefined {
  const accounts = accountsByProfile.get(profileId) ?? [profileId];
  const latest = accounts.map(id => data.accounts[id]).filter(Boolean)
    .sort((a, b) => (b.lastMatch ?? '').localeCompare(a.lastMatch ?? ''))[0];
  if (!latest) return;
  const tier = data.tiers.find(entry => entry.tier === latest.tier);
  return {
    tier: latest.tier,
    subrank: latest.subrank,
    name: tier?.name ?? `Tier ${latest.tier}`,
    color: tier?.color ?? '#7c7c7c',
    emblem: `/ranks/${latest.tier}.webp`,
  };
}
