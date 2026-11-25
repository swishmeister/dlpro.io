const identities: Partial<Record<number, {accountId: number; name: string}>> = {
  // https://www.deadfrag.com/news/2026-10-22-melee-creeps-continues-their-reign-of-terror-in-dlns-na-61
  271562520: {accountId: 399289886, name: 'C9 Average'},
  // https://www.deadfrag.com/roster-events/408
  302551575: {accountId: 302551575, name: 'Douge'},
};

export function primaryAccount(accountId: number) {
  return identities[accountId]?.accountId ?? accountId;
}

export function primaryPlayerName(accountId: number | null | undefined, name: string) {
  return accountId ? identities[accountId]?.name ?? name : name;
}
