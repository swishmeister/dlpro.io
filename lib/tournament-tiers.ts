import prizes from './data/tournament-prizes.json';
import {liquipediaTournamentTitle, prizePoolTier} from './pro-collection.mjs';

const tournamentPrizes = new Map(Object.entries(prizes));

export function tournamentMetadata(sourceUrl: string) {
  const tournament = liquipediaTournamentTitle(sourceUrl) ??
    (/^https:\/\/(?:www\.)?(?:deadfrag\.com|edl\.gg)\/events\/polymarket-tournament(?:-1)?(?:[/?#]|$)/i.test(sourceUrl)
      ? 'Polymarket Tournament #01' : undefined);
  const prize = tournament ? tournamentPrizes.get(tournament) : undefined;
  const tier = prize ? prizePoolTier(prize.prizePoolUsd, prize.format) : undefined;
  return {tournament, tier};
}
