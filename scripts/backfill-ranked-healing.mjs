// One-off: add healing to the matches already in lib/data/ranked.json without adding or removing
// matches. Fetches the stored window from the Deadlock API (same query as the sync) and copies each
// player's final healing total onto their stored match row.
// Usage: node scripts/backfill-ranked-healing.mjs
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

// match id -> account id -> healing
const healing = new Map();
for (let index = 0; index < roster.length; index += 40) {
  const group = roster.slice(index, index + 40);
  for (let from = start; from <= end; from += 4 * 24 * 60 * 60) {
    const to = Math.min(end, from + 4 * 24 * 60 * 60 - 1);
    let beforeId;
    while (true) {
      const page = await get(`/v1/matches/metadata?${rankedQuery(group, from, to, beforeId)}`);
      for (const match of page) for (const player of match.players ?? []) {
        // final_stats holds the end-of-match totals (the query asks for include_player_final_stats).
        const value = player.final_stats?.player_healing;
        if (typeof value !== 'number') continue;
        if (!healing.has(String(match.match_id))) healing.set(String(match.match_id), new Map());
        healing.get(String(match.match_id)).set(player.account_id, value);
      }
      if (page.length < pageSize) break;
      beforeId = Math.min(...page.map(match => match.match_id)) - 1;
    }
  }
}

let filled = 0;
for (const match of snapshot.matches) {
  const value = healing.get(match.matchId)?.get(match.accountId);
  if (value === undefined) continue;
  match.healing = value;
  filled++;
}
await fs.writeFile(`${file}.tmp`, JSON.stringify(snapshot) + '\n');
await fs.rename(`${file}.tmp`, file);
console.log(JSON.stringify({storedMatches: snapshot.matches.length, filled}));
