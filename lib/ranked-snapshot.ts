import ranked from './data/ranked.json';
import type {RankedSnapshot} from './ranked';

/** The stored ranked snapshot. TypeScript can't check the JSON against RankedSnapshot: JSON imports
    widen tuples such as `kda` to arrays and type `bans` with one fixed key per match id. The file is
    written by scripts/sync-ranked.mjs in RankedSnapshot's shape. */
export const rankedSnapshot = ranked as unknown as RankedSnapshot;
