import events from './data/events.json';
import brackets from './data/official-brackets.json';
import {currentTeamName} from './team-brand';
import {primaryPlayerName} from './player-accounts';
import {tournamentMetadata} from './tournament-tiers';
import {isApacEvent} from './pro-collection.mjs';
import {bracketResult} from './competitive-classification.mjs';
import competitiveGames from './data/competitive-server/games.json';
import verifiedSeries from './data/team-official-series.json';
import type {DraftTeam, MatchSummary, MissingGameReason} from '@/components/nightshift/SeriesCard';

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

const bracketsBySeries = new Map(brackets.map(bracket => [bracket.id, bracket]));
const archivedIds = new Set([...events.map(game => game.id), ...supplemental.map(game => game.id)]);
type BracketGame = {game: number; winner: number; listedId?: string; matchId?: string; advantage?: boolean; issue?: string};
/** Why a game the bracket records has no replay here. */
function missingReason(game: BracketGame): MissingGameReason {
  if (game.advantage) return 'advantage';
  if (!game.listedId) return 'no-id';
  return game.issue === 'rejected' ? 'rejected' : 'unavailable';
}
const bracketScores = new Map(brackets.flatMap(bracket => {
  const {wins, finished} = bracketResult(bracket);
  const missing = (bracket.games as BracketGame[]).filter(game => !game.matchId || !archivedIds.has(game.matchId))
    .map(game => ({game: game.game, winner: game.winner - 1, reason: missingReason(game)}));
  return finished ? [[bracket.id, {teams: bracket.teams.map(currentTeamName), wins, games: bracket.games.length, missing}] as const] : [];
}));
const knownStages = new Map(verifiedSeries.flatMap(series => series.matches.map(id =>
  [id, series.stage.replace(/^(NA|EU) /, '')] as const)));
const archive: OfficialMatch[] = [
  ...events.map(game => {
    const identity = game.event.series;
    const stage = (identity && bracketsBySeries.get(identity.id)?.stage) || knownStages.get(game.id);
    const recorded = identity && bracketScores.get(identity.id);
    const teams = identity?.teams.map(currentTeamName);
    const positions = teams && recorded && teams.map(name => recorded.teams.indexOf(name));
    const series = identity && recorded && positions?.length === 2 && positions.every(index => index !== -1)
      ? {...identity, recordedResult: {
        wins: positions.map(index => recorded.wins[index]), games: recorded.games,
        // Bracket winners are numbered in the bracket's team order; the card lists teams in the series' order.
        missing: recorded.missing.map(game => ({...game, winner: positions.indexOf(game.winner)})),
      }}
      : identity;
    const draft = game.event.draft && {teams: game.event.draft.teams.map((team): DraftTeam => ({
      ...team, side: team.side === 'amber' || team.side === 'sapphire' ? team.side : undefined,
    }))};
    return {...game, event: {...game.event, stage: stage ?? game.event.stage, series, draft}};
  }),
  ...supplemental,
];
export const official = archive.filter(({event}) => !isApacEvent(event)).map(match => {
  const {event} = match;
  const teamNames = Object.fromEntries(Object.entries(event.teamNames).map(([side, name]) => [side, currentTeamName(name)]));
  const series = event.series && {...event.series, teams: event.series.teams.map(currentTeamName)};
  const draft = event.draft && {teams: event.draft.teams.map(team => ({...team, name: currentTeamName(team.name)}))};
  const {tier} = tournamentMetadata(series?.sourceUrl ?? '');
  const players = match.players.map(player => ({...player, name: primaryPlayerName(player.accountId, player.name)}));
  return {...match, players, event: {...event, teamNames, series, draft, tier}};
}).sort((a, b) => b.startTime - a.startTime);
