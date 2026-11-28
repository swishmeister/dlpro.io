// One-off: add item imbues to the matches already in lib/data/ranked.json without adding or
// removing matches. Fetches the stored window from the Deadlock API (same query as the sync) and
// copies imbued_ability_id onto each stored item, matched by match, player and purchase index.
// Usage: node scripts/backfill-ranked-imbues.mjs
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const {rankedQuery, pageSize} = await import(pathToFileURL(`${process.cwd()}/lib/ranked-collection.mjs`).href);
const file = 'lib/data/ranked.json';
const snapshot = JSON.parse(await fs.readFile(file, 'utf8'));
const roster = snapshot.roster;
const start = Math.floor(Date.parse(snapshot.start) / 1000), end = Math.floor(Date.parse(snapshot.end) / 1000);

async function get(path) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`https://api.deadlock-api.com${path}`, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(90_000)});
    if (response.ok) return response.json();
    if (response.status === 404) return [];
    if (attempt >= 4) throw new Error(`Deadlock API returned ${response.status}`);
    await delay(3000 * (attempt + 1));
  }
}

// match id -> account id -> raw items
const rawItems = new Map();
for (let index = 0; index < roster.length; index += 40) {
  const group = roster.slice(index, index + 40);
  for (let from = start; from <= end; from += 4 * 24 * 60 * 60) {
    const to = Math.min(end, from + 4 * 24 * 60 * 60 - 1);
    let beforeId;
    while (true) {
      const page = await get(`/v1/matches/metadata?${rankedQuery(group, from, to, beforeId)}`);
      for (const match of page) for (const player of match.players ?? []) {
        if (!rawItems.has(String(match.match_id))) rawItems.set(String(match.match_id), new Map());
        rawItems.get(String(match.match_id)).set(player.account_id, player.items ?? []);
      }
      if (page.length < pageSize) break;
      beforeId = Math.min(...page.map(match => match.match_id)) - 1;
    }
  }
}

let items = 0, imbued = 0, matched = 0;
for (const match of snapshot.matches) {
  const raw = rawItems.get(match.matchId)?.get(match.accountId);
  if (!raw) continue;
  matched++;
  for (const item of match.build.items) {
    items++;
    const source = raw[item.index];
    if (!source || source.item_id !== item.id) continue;
    if (source.imbued_ability_id) { item.imbue = source.imbued_ability_id; imbued++; }
    else delete item.imbue;
  }
}
await fs.writeFile(`${file}.tmp`, JSON.stringify(snapshot) + '\n');
await fs.rename(`${file}.tmp`, file);
console.log(JSON.stringify({storedMatches: snapshot.matches.length, matchedFromApi: matched, items, imbued}));
