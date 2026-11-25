import type {CompetitiveHistoryMatch} from '@/lib/competitive-history';
import {tournamentLogo} from '@/lib/tournament';
import MatchCard from './MatchCard';

export default function CompetitiveMatchCard({game, profileName}: {
  game: CompetitiveHistoryMatch;
  profileName?: string;
}) {
  const scrimmage = game.kind === 'scrim';
  const opponents = `${game.team} vs ${game.opponent}`;
  return <MatchCard matchId={game.matchId}
    hero={game.hero} player={profileName ?? game.player} accountId={profileName ? undefined : game.accountId}
    won={game.won} playedAt={game.playedAt} duration={game.duration} mvp={game.mvp}
    kda={game.kda} netWorth={game.netWorth} heroDamage={game.heroDamage}
    objectiveDamage={game.objectiveDamage} topObjectiveDamage={game.topObjectiveDamage} leadingStats={game.leadingStats}
    details={{
      kind: game.kind, event: scrimmage ? '' : game.event.name, logo: scrimmage ? undefined : tournamentLogo(game.event.name),
      tier: game.eventTier, regions: game.scrimRegions,
      context: scrimmage ? opponents : `${opponents} · ${game.event.stage} · Game ${game.event.game ?? 1}`,
    }}
    detailSource={{
      kind: 'pro', matchId: game.matchId, accountId: game.accountId, url: game.detailUrl, duration: game.duration,
      teamNames: [game.event.teamNames[0] ?? 'Opponents', game.event.teamNames[1] ?? 'Opponents'],
    }}
    healing={game.build?.healing}
    items={game.build?.items}/>;
}
