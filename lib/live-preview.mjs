/* A simulated live game for the live match page's preview (/pro/live?preview), so the page can be seen
   working when no game is on. It produces rows shaped like the broadcast's (lib/live-stats.mjs), so
   the page renders them exactly as it renders a real game. */

import {ticksPerSecond} from './live-stats.mjs';

const steamIdBase = 76561197960265728n;
/** Game seconds that pass per real second: a 30-minute game plays out in seven and a half minutes, so each
    30-second refresh of the scoreboard moves it on two minutes. */
export const previewSpeed = 4;
const preGame = 30;
const length = 30 * 60;
const pauseAt = 11 * 60;
/** Real seconds the game stays paused: long enough to be seen between refreshes. */
export const pauseSeconds = 45;

/** A small seeded random number generator, so the same series always previews the same way. */
function random(seed) {
  let state = [...seed].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** The level a hero's souls reach, roughly as the game's level curve has it. */
const levelFor = souls => Math.min(36, 1 + Math.floor(Math.sqrt(souls / 38)));

/**
 * Plays a simulated game, calling onUpdate(players, rules) every real second and onEnd() when it is
 * over. Returns a function that stops it.
 * @param {{seed: string, teams: {name: string, players: {name: string, accountId: number | null}[]}[],
 *   heroIds: number[], items?: {id: number, cost: number}[],
 *   onUpdate: (players: object[], rules: object) => void, onEnd: () => void}} options
 */
export function startPreview({seed, teams, heroIds, items = [], onUpdate, onEnd}) {
  const roll = random(seed);
  const pick = list => list[Math.floor(roll() * list.length)];
  const heroes = [...heroIds].sort(() => roll() - .5);
  // The series' first team plays Amber or Sapphire at random; each has six players.
  const amber = roll() < .5 ? 0 : 1;
  const players = [2, 3].flatMap((team, side) => {
    const series = teams[side === 0 ? amber : 1 - amber];
    return Array.from({length: 6}, (_, at) => {
      const member = series?.players[at];
      const name = member?.name ?? `${series?.name ?? 'Player'} ${at + 1}`;
      return {
        tick: 0, name, team,
        steamId: member?.accountId ? String(steamIdBase + BigInt(member.accountId)) : null,
        hero: heroes[side * 6 + at] ?? heroes[0] ?? 1,
        level: 1, kills: 0, deaths: 0, assists: 0, souls: 0, lastHits: 0, denies: 0, damage: 0, objective: 0, healing: 0,
        // How this player fares: farm rate, share of fights and how much they heal.
        upgrades: [], spent: 0,
        farm: 650 + roll() * 300, fight: .5 + roll(), heals: roll() < .35 ? .25 + roll() * .4 : roll() * .05,
      };
    });
  });
  // One side is a little stronger, so the soul lead has a story.
  const edge = {2: 1 + (roll() - .5) * .16, 3: 1};
  const rules = {tick: 0, start: preGame, pausedTicks: 0, paused: false, winner: null};
  let clock = 0, paused = 0;

  // Players spend their souls on items as they go, bigger ones as the game goes on, up to a full build.
  const buy = player => {
    if (!items.length || player.upgrades.length >= 16) return;
    const budget = player.souls - player.spent;
    const tier = clock < 8 * 60 ? 800 : clock < 16 * 60 ? 1600 : clock < 24 * 60 ? 3200 : 6400;
    const choices = items.filter(item => item.cost <= Math.min(tier, budget) && item.cost >= tier / 2 && !player.upgrades.includes(item.id));
    if (!choices.length || budget < tier / 2) return;
    const item = pick(choices);
    player.upgrades.push(item.id);
    player.spent += item.cost;
  };

  const second = () => {
    if (clock === pauseAt && paused < pauseSeconds * previewSpeed) {
      paused++;
      rules.paused = true;
      rules.pausedTicks += ticksPerSecond;
      return;
    }
    rules.paused = false;
    clock++;
    const minute = clock / 60;
    for (const player of players) {
      const souls = player.farm / 60 * edge[player.team] * (1 + minute / 25);
      player.souls += souls;
      if (roll() < .14 + minute / 200) player.lastHits++;
      if (roll() < .015) player.denies++;
      player.damage += souls * (.6 + roll() * .8);
      if (minute > 4) player.objective += souls * roll() * .5;
      player.healing += souls * player.heals;
      buy(player);
    }
    // Fights: more often as the game goes on.
    if (roll() < .02 + minute / 700) {
      const team = roll() < edge[2] / (edge[2] + 1) ? 2 : 3;
      const side = players.filter(player => player.team === team);
      const killer = side.reduce((best, player) => roll() * player.fight > roll() * best.fight ? player : best);
      const victim = pick(players.filter(player => player.team !== team));
      killer.kills++;
      killer.souls += 250 + minute * 20;
      victim.deaths++;
      for (const helper of side) if (helper !== killer && roll() < .35) { helper.assists++; helper.souls += 80; }
    }
  };

  const timer = setInterval(() => {
    for (let at = 0; at < previewSpeed && clock < length; at++) second();
    rules.tick = (preGame + clock) * ticksPerSecond + rules.pausedTicks;
    if (clock >= length) {
      const total = team => players.filter(player => player.team === team).reduce((sum, player) => sum + player.souls, 0);
      rules.winner = total(2) >= total(3) ? 2 : 3;
    }
    onUpdate(players.map(player => ({
      tick: rules.tick, name: player.name, team: player.team, steamId: player.steamId, hero: player.hero, level: levelFor(player.souls),
      kills: player.kills, deaths: player.deaths, assists: player.assists, souls: Math.round(player.souls),
      lastHits: player.lastHits, denies: player.denies, damage: Math.round(player.damage), upgrades: [...player.upgrades],
      objective: Math.round(player.objective), healing: Math.round(player.healing),
    })), {...rules});
    if (rules.winner) { clearInterval(timer); onEnd(); }
  }, 1000);
  return () => clearInterval(timer);
}
