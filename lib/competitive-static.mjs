/* Competitive builds (each player's items and skill order in a pro game or scrim) are most of the competitive
   data: about 9 MB of lib/data/competitive-games.json and all of lib/data/archive-builds.json. Bundled into the
   Worker they were parsed by every page that touched the match archive, though only player profiles and hero
   pages show them. At build time (vite.config.ts) they are split out:

   - lib/data/competitive-server/games.json: competitive-games.json without builds, which the server bundles;
   - public/data/competitive/builds/account-<id>.json and hero-<id>.json: builds by "<game id>-<slot>", which a
     profile or hero page reads for just that player or hero (lib/competitive-history.ts). */

export const competitiveServerDir = 'lib/data/competitive-server';
export const competitiveStaticDir = 'data/competitive';
export const buildKey = (gameId, slot) => `${gameId}-${slot}`;

/** The files to write: {server: [{name, body}], static: [{name, body}]}. events: the event archive (its games'
    builds are in archiveBuilds); games: competitive-games.json; archiveBuilds: archive-builds.json. */
export function competitiveFiles({events, games, archiveBuilds}) {
  const byAccount = new Map(), byHero = new Map();
  const add = (map, id, key, build) => {
    if (!map.has(id)) map.set(id, {});
    map.get(id)[key] = build;
  };
  // The same games competitive history lists: the archive's, then saved games it doesn't have.
  const archived = new Set(events.map(game => game.id));
  for (const game of [...events, ...games.filter(game => !archived.has(game.id))]) {
    for (const player of game.players) {
      const build = player.build ?? archiveBuilds[game.id]?.[player.slot];
      if (!build) continue;
      const key = buildKey(game.id, player.slot);
      if (Number.isSafeInteger(player.accountId) && player.accountId > 0) add(byAccount, player.accountId, key, build);
      if (Number.isSafeInteger(player.heroId)) add(byHero, player.heroId, key, build);
    }
  }
  const slim = games.map(game => ({...game, players: game.players.map(player => {
    const rest = {...player};
    delete rest.build;
    return rest;
  })}));
  return {
    server: [{name: 'games.json', body: JSON.stringify(slim)}],
    static: [
      ...[...byAccount].map(([id, builds]) => ({name: `builds/account-${id}.json`, body: JSON.stringify(builds)})),
      ...[...byHero].map(([id, builds]) => ({name: `builds/hero-${id}.json`, body: JSON.stringify(builds)})),
    ],
  };
}
