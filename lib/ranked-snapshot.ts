/// <reference types="vite/client" />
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
// One lazily loaded module per account, so a request evaluates only the builds it needs.
const buildFiles = import.meta.glob('./data/ranked-server/builds/*.json', {import: 'default'}) as Record<string, () => Promise<Builds>>;

/** An account's ranked builds by match row id (RankedMatch.id). */
export async function rankedBuilds(accountId: number): Promise<Builds> {
  const load = buildFiles[`./data/ranked-server/builds/${accountId}.json`];
  return load ? await load() : {};
}

/** A summary match with its build restored, or undefined when the build is missing. */
export function withBuild(match: RankedSummaryMatch, builds: Builds): RankedMatch | undefined {
  const build = builds[match.id];
  return build && {...match, build};
}
