import ranked from './data/ranked.json';
import {competitiveHistory} from './competitive-history';
import type {HeroPick, RankedSnapshot} from './ranked';

const {patches} = ranked as RankedSnapshot;
/* Published patches, oldest first; a match belongs to the latest patch published before it. */
const timeline = patches.filter(patch => patch.id !== 'unknown').sort((a, b) => a.id.localeCompare(b.id));

export function patchAt(playedAt: string) {
  let found = 'unknown';
  for (const patch of timeline) if (patch.id <= playedAt) found = patch.id;
  return found;
}

/** Every scored pick in official matches and scrimmages, for hero stats on the Pro tab of hero pages. */
export const proPicks: HeroPick[] = competitiveHistory.flatMap(({matchId, playedAt, hero, won}) =>
  won === null ? [] : [{matchId, playedAt, hero, won, patch: patchAt(playedAt)}]);

const used = new Set(competitiveHistory.map(match => patchAt(match.playedAt)));
/** Patches with pro matches, newest first. */
export const proPatches = [
  ...patches.filter(patch => patch.id !== 'unknown' && used.has(patch.id)),
  ...(used.has('unknown') ? [{id: 'unknown', name: 'Patch unknown'}] : []),
].map(({id, name}) => ({id, name}));

export type ProPickSample = {patches: {id: string; name: string}[]; picks: HeroPick[]};
