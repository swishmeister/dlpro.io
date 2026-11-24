import events from './data/events.json';
import competitiveGames from './data/competitive-games.json';
import verifiedSeries from './data/team-official-series.json';
import type {DraftTeam, MatchSummary} from '@/components/nightshift/SeriesCard';

export type OfficialMatch = MatchSummary & {
  startTime: number;
  detailUrl: string;
  event: MatchSummary['event'] & {date: string; teamNames: Record<number, string>};
};

const archived = new Map(events.map(game => [game.id, game]));
const savedGames = new Map(competitiveGames.filter(game => game.kind === 'pro').map(game => [game.id, game]));

const supplemental = verifiedSeries.flatMap(series => {
  const archivedEvent = series.matches.map(id => archived.get(id)?.event).find(event => event);
  const region = archivedEvent?.region ?? (series.stage.startsWith('NA ') ? 'NA' : series.stage.startsWith('EU ') ? 'EU' : 'International');
  const stage = series.stage.replace(/^(NA|EU) /, '');
  const identity = archivedEvent?.series ?? {
    id: series.id, teams: series.teams, bestOf: series.matches.length > 1 ? 3 : 1, sourceUrl: series.sourceUrl,
  };
  return series.matches.flatMap((id, index) => {
    const game = savedGames.get(id);
    if (!game || archived.has(id)) return [];
    const {startTime, duration, winner, detailUrl} = game;
    return [{
      id, startTime, duration, winner, detailUrl, players: game.players,
      event: {
        name: archivedEvent?.name ?? series.event, date: archivedEvent?.date ?? series.date,
        region, stage, game: index + 1, sourceUrl: series.sourceUrl,
        teamNames: {0: game.event.teamNames[0], 1: game.event.teamNames[1]},
        series: identity,
      },
    }];
  });
});

const knownStages = new Map(verifiedSeries.flatMap(series => series.matches.map(id =>
  [id, series.stage.replace(/^(NA|EU) /, '')] as const)));
export const official: OfficialMatch[] = [
  ...events.map(game => {
    const stage = knownStages.get(game.id);
    const draft = game.event.draft && {teams: game.event.draft.teams.map((team): DraftTeam => ({
      ...team, side: team.side === 'amber' || team.side === 'sapphire' ? team.side : undefined,
    }))};
    return {...game, event: {...game.event, stage: stage ?? game.event.stage, draft}};
  }),
  ...supplemental,
].sort((a, b) => b.startTime - a.startTime);
