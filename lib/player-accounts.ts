// Deadfrag identifies this alternate account in both Night Shift #61 finals games.
// https://www.deadfrag.com/news/2026-10-22-melee-creeps-continues-their-reign-of-terror-in-dlns-na-61
const aliases: Partial<Record<number, {accountId: number; name: string}>> = {
  271562520: {accountId: 399289886, name: 'C9 Average'},
};

export function primaryAccount(accountId: number) {
  return aliases[accountId]?.accountId ?? accountId;
}

export function primaryPlayerName(accountId: number, name: string) {
  return aliases[accountId]?.name ?? name;
}
