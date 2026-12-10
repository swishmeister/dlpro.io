import type {LiveListing} from '@/components/nightshift/LiveSeries';
import {eventHref, type EventSeries, type ProEvent} from './events';
import {findSeries, liveTeam, readLiveGame} from './live-match';
import {streamFor} from './live-streams';
import {official, type OfficialMatch} from './pro-archive';

/* What the live series popup (components/nightshift/LiveSeries.tsx) needs for a series being played: its
   teams' rosters, the stream to watch, the games already archived and the game the stream watcher saw. */

export async function liveListing(event: ProEvent, series: EventSeries, test = false, games?: OfficialMatch[]): Promise<LiveListing> {
  return {
    series: {id: series.id, stage: series.stage, bestOf: series.bestOf, teams: series.teams, wins: series.wins},
    event: {name: event.name, tier: event.tier, regions: event.regions, href: eventHref(event.title), url: event.url},
    teams: series.teams.map(liveTeam),
    watchUrl: streamFor(event)?.watchUrl ?? '',
    games: games ?? official.filter(game => game.event.series?.id === series.id),
    game: test ? null : await readLiveGame(series.id).catch(() => null),
    test,
  };
}

/** The listing for a series by its ID, when it is from a tournament tracked live (Night Shift). */
export async function liveListingFor(seriesId: string) {
  const found = findSeries(seriesId);
  return found && streamFor(found.event) ? liveListing(found.event, found.series) : null;
}
