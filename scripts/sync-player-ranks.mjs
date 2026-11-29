// Refreshes tracked players' matchmaking ranks from the Deadlock API into
// lib/data/player-ranks.json.
// Usage: node scripts/sync-player-ranks.mjs
import fs from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const file = 'lib/data/player-ranks.json';

async function get(path, retries = 3) {
  for (let attempt = 0; ; attempt++) {
    const result = await fetch(`https://api.deadlock-api.com${path}`, {
      headers: {Accept: 'application/json'},
      signal: AbortSignal.timeout(60_000),
    });
    if (result.ok) return result.json();
    if (![429, 500, 502, 503, 504].includes(result.status) || attempt >= retries) {
      throw new Error(`Deadlock API returned ${result.status} for ${path.split('?')[0]}.`);
    }
    await result.body?.cancel();
    await delay(2000 * (attempt + 1));
  }
}

const ranked = JSON.parse(await fs.readFile('lib/data/ranked.json', 'utf8'));
const accountIds = [...new Set(ranked.roster.map(player => player.id))].sort((a, b) => a - b);
if (!accountIds.length) throw new Error('No tracked accounts in lib/data/ranked.json.');

// Matchmaking rank at the end of each account's latest ranked match.
const accounts = {};
for (let index = 0; index < accountIds.length; index += 50) {
  const group = accountIds.slice(index, index + 50);
  const rows = await get(`/v1/players/rank?account_ids=${group.join(',')}`);
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!Number.isInteger(row.account_id) || !Number.isInteger(row.badge)) continue;
    accounts[row.account_id] = {
      badge: row.badge, tier: row.rank, subrank: row.subrank,
      lastMatch: row.last_match?.start_time ? new Date(row.last_match.start_time * 1000).toISOString() : null,
    };
  }
}

const tiers = (await get('/v1/assets/ranks')).map(({tier, name, color}) => ({tier, name, color}));
const next = {tiers, accounts};

const previous = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
const unchanged = previous && ['tiers', 'accounts'].every(key => JSON.stringify(previous[key]) === JSON.stringify(next[key]));
if (unchanged) {
  console.log('Player ranks are unchanged.');
} else {
  await fs.writeFile(`${file}.tmp`, JSON.stringify({updatedAt: new Date().toISOString(), ...next}, null, 1) + '\n');
  await fs.rename(`${file}.tmp`, file);
}
console.log(JSON.stringify({trackedAccounts: accountIds.length, ranked: Object.keys(accounts).length}));
