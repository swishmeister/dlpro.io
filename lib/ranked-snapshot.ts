import {readStaticJson} from './static-assets';
import summary from './data/ranked-server/summary.json';
import type {RankedMatch, RankedSnapshot} from './ranked';

/* The server's copy of the ranked snapshot, split from lib/data/ranked.json at build time (see
   rankedServerFiles in lib/ranked-static.mjs). Server code must not import ranked.json itself: holding
   the whole 25 MB snapshot runs the Worker past its memory and CPU limits (error 1102). */

/** A ranked match without its item and skill build, which only the profile page needs. */
export type RankedSummaryMatch = Omit<RankedMatch, 'build'> & {build: Pick<RankedMatch['build'], 'duration'>};
/** bans: kept (they are small) so server pages can score heroes as the ranked page does. */
export type RankedSummary = Omit<RankedSnapshot, 'matches'> & {matches: RankedSummaryMatch[]};

/** Every ranked match, without builds. TypeScript can't check the JSON against RankedSummary: JSON imports
    widen tuples such as `kda` to arrays. The file is written in RankedSummary's shape. */
export const rankedSnapshot = summary as unknown as RankedSummary;

type Builds = Record<string, RankedMatch['build']>;

/** An account's ranked builds by match row id (RankedMatch.id), read from the static file the build publishes
    for it (/data/ranked/builds/<account>.json, see vite.config.ts) through the Worker's ASSETS binding, so
    only the profile being rendered is ever loaded. No file (an account without matches) is no builds. */
export async function rankedBuilds(accountId: number): Promise<Builds> {
  if (!Number.isSafeInteger(accountId)) return {};
  return await readStaticJson<Builds>(`data/ranked/builds/${accountId}.json`) ?? {};
}

/** A summary match with its build restored, or undefined when the build is missing. */
export function withBuild(match: RankedSummaryMatch, builds: Builds): RankedMatch | undefined {
  const build = builds[match.id];
  return build && {...match, build};
}
