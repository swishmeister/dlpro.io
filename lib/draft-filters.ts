/* The pro tournament filters, shared by Draft Stats and the Pro tab of hero pages, which Draft Stats links to
   with its filters in the address. Kept free of data imports so client components can use it without
   bundling the archive. */

/** Draft Stats' filters: any mix of each, null for all. Tier '' is Unrated; series are series ids. */
export type DraftFilter = {patches: string[] | null; regions: string[] | null; tiers: string[] | null; events: string[] | null;
  series: string[] | null; teams: string[] | null};
/** An official game's tournament (event), tier ('' when unrated) and region. */
export type ProGame = {event: string; tier: string; region: string};
export type MatchKind = 'pro' | 'scrim';
/** The hero page Pro tab's filters: any mix of each, null for all. Region, tier and tournament only apply to
    official matches (scrims have none); match type and team apply to both. */
export type ProFilter = {kinds: MatchKind[] | null; regions: string[] | null; tiers: string[] | null; events: string[] | null; teams: string[] | null};

export const noProFilter: ProFilter = {kinds: null, regions: null, tiers: null, events: null, teams: null};
/** The Pro tab's default: official tournament matches only (scrims are one filter away). */
export const defaultProFilter: ProFilter = {...noProFilter, kinds: ['pro']};
export const kindOptions: {id: MatchKind; label: string}[] = [{id: 'pro', label: 'Officials'}, {id: 'scrim', label: 'Scrims'}];
/** Tournament tiers to filter by; games from events without a tier sit under Unrated. */
export const tierOptions = [{id: 'S', label: 'S'}, {id: 'A', label: 'A'}, {id: 'B', label: 'B'}, {id: 'C', label: 'C'},
  {id: 'D', label: 'D'}, {id: '', label: 'Unrated'}];
export const regionOptions = [{id: 'NA', label: 'NA'}, {id: 'EU', label: 'EU'}, {id: 'International', label: 'International'}];

/** Whether a pro match or pick passes the Pro tab's filters. game: the official game's details (none for scrims). */
export function inProFilter(kind: MatchKind, game: ProGame | undefined, team: string, filter: ProFilter) {
  if (filter.kinds && !filter.kinds.includes(kind)) return false;
  if (filter.teams && !filter.teams.includes(team)) return false;
  if (kind === 'scrim' || (!filter.regions && !filter.tiers && !filter.events)) return true;
  return Boolean(game) && (!filter.regions || filter.regions.includes(game!.region))
    && (!filter.tiers || filter.tiers.includes(game!.tier)) && (!filter.events || filter.events.includes(game!.event));
}

export function proFilterActive(filter: ProFilter) {
  return Object.values(filter).some(value => value !== null);
}

/** The hero page link for a hero in the Draft Stats view: its Pro tab, officials only, with the same filters. The hero
    page gets the same patches and has no series filter (the tournaments stand in). */
export function draftHeroHref(heroId: number, filter: DraftFilter, seriesEvents: string[] = []) {
  const query = new URLSearchParams({type: 'pro', patch: filter.patches?.join(',') ?? '', kind: 'pro'});
  for (const region of filter.regions ?? []) query.append('region', region);
  if (filter.regions?.length === 0) query.set('region', 'none');
  if (filter.tiers) query.set('tier', filter.tiers.map(tier => tier || 'unrated').join(',') || 'none');
  const events = filter.series ? seriesEvents : filter.events;
  for (const event of events ?? []) query.append('event', event);
  if (events?.length === 0) query.set('event', 'none');
  for (const team of filter.teams ?? []) query.append('team', team);
  if (filter.teams?.length === 0) query.set('team', 'none');
  return `/heroes/${heroId}?${query}`;
}

type SearchParams = Record<string, string | string[] | undefined>;
/** A filter's values in the address: repeated keys (event names can hold commas), or one comma-separated value. */
const list = (params: SearchParams, key: string, split = false) => {
  const value = params[key];
  if (value === undefined) return null;
  const values = (Array.isArray(value) ? value : [value]).flatMap(entry => split ? entry.split(',') : [entry]);
  return values.includes('none') ? [] : values;
};

/** The Pro tab's filters in a hero page's address (no filter for any that are missing). */
export function readProFilter(params: SearchParams): ProFilter {
  return {
    kinds: list(params, 'kind', true)?.filter((kind): kind is MatchKind => kind === 'pro' || kind === 'scrim') ?? null,
    regions: list(params, 'region'),
    tiers: list(params, 'tier', true)?.map(tier => tier === 'unrated' ? '' : tier) ?? null,
    events: list(params, 'event'),
    teams: list(params, 'team'),
  };
}
