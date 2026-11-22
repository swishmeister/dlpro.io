import snapshot from '@/lib/data/ranked.json';
import catalog from '@/lib/data/catalog.json';
import {inventoryAt, normalizeMatch} from '@/lib/deadlock.mjs';
import {apiError, provider} from '@/lib/provider';
import type {RankedItem, RankedMatchDetails, RankedScoreboard, RankedScoreboardPlayer, RankedTelemetry} from '@/lib/ranked';

const accountsByMatch = new Map<string, Set<number>>();
for (const {matchId, accountId} of snapshot.matches) {
  const accounts = accountsByMatch.get(matchId) ?? new Set<number>();
  accounts.add(accountId);
  accountsByMatch.set(matchId, accounts);
}

const rosterNames = new Map(snapshot.roster.map(({id, name}) => [id, name]));
type MatchCacheEntry = {
  expires: number;
  result: Promise<RankedMatchDetails>;
  profileNames?: Promise<Record<number, string>>;
};
const cache = new Map<string, MatchCacheEntry>();
const cacheLifetime = 60 * 60 * 1000;

async function fetchMatchDetails(id: string, accounts: Set<number>): Promise<RankedMatchDetails> {
  const raw = await provider(`/v1/matches/${id}/metadata?disable_steam=true`, 0);
  const match = raw.match_info;
  if (String(match?.match_id) !== id || match.match_mode !== 4 || match.game_mode !== 1) {
    throw new Error('The provider returned invalid ranked match details.');
  }
  const {players, winner, duration} = normalizeMatch(raw, catalog) as {
    players: (Omit<RankedScoreboardPlayer, 'mvp'> & RankedTelemetry & {purchases: RankedItem[]})[];
    winner: number | null;
    duration: number;
  };
  const mvpSlots = new Set<number>(match.players
    .filter((player: {mvp_rank?: number}) => player.mvp_rank === 1)
    .map((player: {player_slot: number}) => player.player_slot));
  const timelines: Record<number, RankedTelemetry> = {};
  for (const player of players) {
    if (!accounts.has(player.accountId)) continue;
    const {damageSources, damageSourceTimeline, timelineVerified, soulSources, soulSourceTimeline, soulsEarned} = player;
    timelines[player.accountId] = {damageSources, damageSourceTimeline, timelineVerified, soulSources, soulSourceTimeline, soulsEarned};
  }
  return {
    timelines,
    scoreboard: {
      winner,
      players: players.map(({accountId, slot, team, name, hero, heroId, image, netWorth, kills, deaths, assists, damage, objectiveDamage, healing, purchases}) => ({
        accountId, slot, team, name: rosterNames.get(accountId) ?? name, hero, heroId, image, mvp: mvpSlots.has(slot),
        netWorth, kills, deaths, assists, damage, objectiveDamage, healing, items: inventoryAt({purchases}, duration),
      })),
    },
  };
}

async function fetchProfileNames(scoreboard: RankedScoreboard): Promise<Record<number, string>> {
  const accounts = new Set(scoreboard.players.map(player => player.accountId).filter(id => id > 0 && !rosterNames.has(id)));
  if (!accounts.size) return {};
  const profiles: {account_id: number; personaname: string}[] | null = await provider(
    `/v1/players/steam?account_ids=${[...accounts].sort((a, b) => a - b).join(',')}`, 0, 45_000,
  ).catch(() => null);
  if (!Array.isArray(profiles)) return {};
  return Object.fromEntries(profiles.filter(profile => accounts.has(profile?.account_id) && typeof profile.personaname === 'string')
    .map(({account_id, personaname}) => [account_id, personaname.trim()]));
}

export async function GET(request: Request, {params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  const accounts = accountsByMatch.get(id);
  if (!accounts) return Response.json({error: 'Match is outside this ranked snapshot.'}, {status: 404});

  let entry = cache.get(id);
  if (!entry || entry.expires <= Date.now()) {
    cache.delete(id);
    if (cache.size >= 48) cache.delete(cache.keys().next().value!);
    entry = {expires: Date.now() + cacheLifetime, result: fetchMatchDetails(id, accounts)};
    cache.set(id, entry);
  }

  try {
    const details = await entry.result;
    const headers = {'Cache-Control': 'private, max-age=3600'};
    const view = new URL(request.url).searchParams.get('view');
    if (view === 'scoreboard') return Response.json(details.scoreboard, {headers});
    if (view === 'match') return Response.json(details, {headers});
    if (view === 'names') {
      entry.profileNames ??= fetchProfileNames(details.scoreboard);
      return Response.json(await entry.profileNames, {headers});
    }
    return Response.json(details.timelines, {headers});
  } catch (error) {
    if (cache.get(id) === entry) cache.delete(id);
    if (error && typeof error === 'object' && 'status' in error) return apiError(error);
    return Response.json({error: 'Could not load the match details from Deadlock API.'}, {status: 502});
  }
}
