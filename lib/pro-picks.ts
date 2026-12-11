import {rankedSnapshot} from './ranked-snapshot';
import {competitiveHistory} from './competitive-history';
import type {ProGame} from './draft-filters';
import {official} from './pro-archive';
import type {HeroPick} from './ranked';

const {patches} = rankedSnapshot;
/* Published patches, oldest first; a match belongs to the latest patch published before it. */
const timeline = patches.filter(patch => patch.id !== 'unknown').sort((a, b) => a.id.localeCompare(b.id));

export function patchAt(playedAt: string) {
  let found = 'unknown';
  for (const patch of timeline) if (patch.id <= playedAt) found = patch.id;
  return found;
}

/** A pick on the Pro tab: team is the player's team, for the team filter. */
export type ProPick = HeroPick & {team: string};

/** Every scored pick in official matches and scrimmages, for hero stats on the Pro tab of hero pages. */
export const proPicks: ProPick[] = competitiveHistory.flatMap(({matchId, playedAt, hero, won, team}) =>
  won === null ? [] : [{matchId, playedAt, hero, won, team, patch: patchAt(playedAt)}]);

const officialGames = new Map(official.map(game => [game.id, game]));
/** Tournament, tier and region of each official game, for the Pro tab's filters (scrims have none). Taken from the
    official archive, as Draft Stats does, with the match's own event as a fallback. */
export const proGames: Record<string, ProGame> = {};
for (const match of competitiveHistory) {
  if (match.kind !== 'pro' || proGames[match.matchId]) continue;
  const event = officialGames.get(match.matchId)?.event;
  proGames[match.matchId] = {event: event?.name ?? match.event.name, tier: event?.tier ?? match.eventTier ?? '',
    region: event?.region ?? match.event.region ?? ''};
}

const used = new Set(competitiveHistory.map(match => patchAt(match.playedAt)));
/** Patches with pro matches, newest first. */
export const proPatches = [
  ...patches.filter(patch => patch.id !== 'unknown' && used.has(patch.id)),
  ...(used.has('unknown') ? [{id: 'unknown', name: 'Patch unknown'}] : []),
].map(({id, name}) => ({id, name}));

export type ProPickSample = {patches: {id: string; name: string}[]; picks: ProPick[]; games: Record<string, ProGame>;
  /** Draft bans by official game (both sides' known), and the drafted heroes: for the Pro meta tier. */
  bans: Record<string, number[]>; roster: {id: number; name: string; image: string}[]};
