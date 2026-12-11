/* The ranked snapshot (lib/data/ranked.json) is published as static files under /data/ranked/ at build
   time (see vite.config.ts), so Cloudflare serves it straight from its asset store. Building the 25 MB
   response in the Worker on every request ran past the Worker's memory and CPU limits.

   index.json holds everything but the matches, plus the list of match files. Matches are split by
   patch, and a large patch into several parts, to stay well under Cloudflare's 25 MiB limit per file. */

export const rankedStaticDir = 'data/ranked';
const maxPartBytes = 10 * 1024 * 1024;

/** Published patches the ranked page offers: the newest patch (even before it has matches) and every patch with matches. */
export function offeredPatches(snapshot) {
  const withMatches = new Set(snapshot.matches.map(match => match.patch));
  const latest = snapshot.patches.find(patch => patch.id !== 'unknown');
  return snapshot.patches.filter(patch => patch === latest || withMatches.has(patch.id));
}

/** The files to publish: [{name, body}], index.json first. */
export function rankedStaticFiles(snapshot) {
  const byPatch = new Map();
  for (const match of snapshot.matches) {
    if (!byPatch.has(match.patch)) byPatch.set(match.patch, []);
    byPatch.get(match.patch).push(match);
  }

  const files = [];
  for (const [patch, matches] of byPatch) {
    const slug = patch.replace(/[^0-9A-Za-z-]/g, '-');
    const ids = new Set(matches.map(match => match.matchId));
    const bans = Object.fromEntries(Object.entries(snapshot.bans ?? {}).filter(([id]) => ids.has(id)));
    // Split a patch into parts of at most maxPartBytes; a match's rows and bans stay together in one part.
    const parts = [];
    // The snapshot keeps a match's rows next to each other (sorted by time, then match id).
    let current = {matches: [], bans: {}}, size = 0;
    for (const match of matches) {
      const rowSize = JSON.stringify(match).length + 1;
      const startsMatch = current.matches.at(-1)?.matchId !== match.matchId;
      if (size + rowSize > maxPartBytes && current.matches.length && startsMatch) {
        parts.push(current);
        current = {matches: [], bans: {}};
        size = 0;
      }
      current.matches.push(match);
      if (bans[match.matchId]) current.bans[match.matchId] = bans[match.matchId];
      size += rowSize;
    }
    parts.push(current);
    parts.forEach((part, index) => files.push({name: `${slug}${parts.length > 1 ? `.${index + 1}` : ''}.json`, body: JSON.stringify(part)}));
  }

  const index = Object.fromEntries(Object.entries(snapshot).filter(([key]) => key !== 'matches' && key !== 'bans'));
  Object.assign(index, {patches: offeredPatches(snapshot), files: files.map(file => file.name)});
  return [{name: 'index.json', body: JSON.stringify(index)}, ...files];
}

/** Rebuilds the snapshot from the published index and match files, as the ranked page does. */
export function joinRankedStaticFiles(index, parts) {
  const rest = Object.fromEntries(Object.entries(index).filter(([key]) => key !== 'files'));
  const matches = parts.flatMap(part => part.matches)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt) || Number(b.matchId) - Number(a.matchId) || a.accountId - b.accountId);
  return {...rest, matches, bans: Object.assign({}, ...parts.map(part => part.bans))};
}

/* The server's copy of the snapshot, written under lib/data/ranked-server/ at build time (generated, not
   committed). Importing all of ranked.json made the Worker hold the whole 25 MB snapshot to render a
   player profile, which ran past its memory and CPU limits ("Worker exceeded resource limits", error 1102).
   Item and skill builds are nearly all of that size, so summary.json keeps every match without its
   build (but with its duration), and builds/<account>.json holds one account's builds by match row id,
   which the Worker loads only for the profile it renders. The builds are published as static files
   (public/data/ranked/builds/) rather than bundled: as modules they were over half the Worker's code. */
export const rankedServerDir = 'lib/data/ranked-server';

/** The files to write: [{name, body}], summary.json first. */
export function rankedServerFiles(snapshot) {
  const builds = new Map();
  const matches = snapshot.matches.map(({build, ...match}) => {
    if (!builds.has(match.accountId)) builds.set(match.accountId, {});
    builds.get(match.accountId)[match.id] = build;
    return {...match, build: {duration: build.duration}};
  });
  const {start, end, roster, patches, updates = [], bans = {}} = snapshot;
  return [
    {name: 'summary.json', body: JSON.stringify({start, end, roster, patches, updates, bans, matches})},
    ...[...builds].map(([account, byMatch]) => ({name: `builds/${account}.json`, body: JSON.stringify(byMatch)})),
  ];
}
