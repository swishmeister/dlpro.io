import {heroes as catalogHeroes} from './data/catalog.json';
import {listEvents} from './events';
import {heroMinimapIcon} from './hero-portraits';
import {listPlayerHistories} from './player-history';
import {official} from './pro-archive';
import {rankedSnapshot} from './ranked-snapshot';
import {listTeams} from './team-history';

/* The index behind the search bar in the site header: every player, team, tournament and hero with a page. It is
   served by /api/search and fetched the first time someone uses the bar, so pages don't carry it. */

export type SearchEntry = {kind: 'player' | 'team' | 'event' | 'hero'; name: string; href: string;
  /** A short second line, such as a player's match counts or a tournament's date. */
  detail?: string;
  /** Other names the entry is found by (a team's old names, a tournament's Liquipedia title). */
  aliases?: string[];
  /** A hero's minimap icon or a team's logo name. */
  icon?: string};

const catalog: Readonly<Record<string, {name: string; image: string} | undefined>> = catalogHeroes;
const matches = (count: number, kind: string) => `${count} ${kind} ${count === 1 ? 'match' : 'matches'}`;

export function searchIndex(): SearchEntry[] {
  const players: SearchEntry[] = listPlayerHistories().map(player => ({
    kind: 'player', name: player.name, href: `/players/${player.id}`,
    detail: [player.pro && matches(player.pro, 'pro'), player.ranked && matches(player.ranked, 'ranked')].filter(Boolean).join(' · ') || undefined,
  }));
  const teams: SearchEntry[] = listTeams().map(team => ({kind: 'team', name: team.name, href: `/teams/${team.slug}`}));
  const events: SearchEntry[] = [...listEvents()].sort((a, b) => b.start.localeCompare(a.start)).map(event => ({
    kind: 'event', name: event.name, href: `/pro/events/${event.slug}`, aliases: [event.title],
    detail: [event.start, event.tier && `${event.tier}-tier`, event.regions.join(' / ')].filter(Boolean).join(' · '),
  }));
  // Only heroes that have been played: the catalog also lists heroes still in development.
  const played = new Set([
    ...rankedSnapshot.matches.map(match => match.hero.id),
    ...official.flatMap(game => game.players.flatMap(player => player.heroId ? [player.heroId] : [])),
  ]);
  const heroes: SearchEntry[] = [...played].flatMap(id => {
    const hero = catalog[id];
    return hero ? [{kind: 'hero' as const, name: hero.name, href: `/heroes/${id}`, icon: heroMinimapIcon(id, hero.image)}] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  return [...players, ...teams, ...events, ...heroes];
}
