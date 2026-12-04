import fs from 'node:fs';
import {isApacEvent} from '../lib/pro-collection.mjs';
import {inventoryAt, normalizeMatch, tierThreeOrder} from '../lib/deadlock.mjs';

const read = path => JSON.parse(fs.readFileSync(path));
const catalog = read('lib/data/catalog.json');
const profiles = read('lib/data/profiles.json');
const registry = read('lib/data/registry.json');
const summaries = [];
const draftHeroes = {};
const finalBuilds = {};

fs.mkdirSync('public/data/matches', {recursive: true});
for (const event of registry.filter(event => !isApacEvent(event))) {
  const raw = read(`lib/data/raw/${event.id}.json`);
  const winner = raw.match_info.winning_team;
  const teamNames = {
    [winner]: event.winnerName,
    [1 - winner]: event.teams.find(name => name !== event.winnerName),
  };
  const match = normalizeMatch(raw, catalog, profiles, {...event, teamNames});
  const detailPath = `public/data/matches/${match.id}.json`;
  if (fs.existsSync(detailPath)) match.fetchedAt = read(detailPath).fetchedAt ?? match.fetchedAt;
  fs.writeFileSync(detailPath, JSON.stringify(match));
  finalBuilds[match.id] = Object.fromEntries(match.players.map(player => [
    player.slot, {healing: player.healing, items: inventoryAt(player, match.duration).slice(0, 12), skills: tierThreeOrder(player)},
  ]));
  const players = match.players.map(({
    slot, team, name, hero, heroId, image, kills, deaths, assists, damage, objectiveDamage, healing, netWorth, accountId, steamId, mvp,
  }) => ({slot, team, name, hero, heroId, image, kills, deaths, assists, damage, objectiveDamage, healing, netWorth, accountId, steamId, mvp}));
  summaries.push({...match, players, detailUrl: `/data/matches/${match.id}.json`});
  for (const team of event.draft?.teams ?? []) {
    for (const id of [...(team.picks ?? []), ...(team.bans ?? [])]) {
      const {name, image} = catalog.heroes[id];
      draftHeroes[id] = {name, image};
    }
  }
}
summaries.sort((a, b) => b.startTime - a.startTime);
fs.writeFileSync('lib/data/events.json', JSON.stringify(summaries));
fs.writeFileSync('lib/data/archive-builds.json', JSON.stringify(finalBuilds));
fs.writeFileSync('lib/data/draft-heroes.json', JSON.stringify(draftHeroes, null, 2) + '\n');
console.log(`${summaries.length} matches normalized; ${summaries.reduce((sum, match) => sum + match.players.length, 0)} builds.`);
