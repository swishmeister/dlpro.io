import events from './data/events.json';
import competitiveGames from './data/competitive-server/games.json';
import verifiedSeries from './data/team-official-series.json';
import verifiedTrophies from './data/team-trophies.json';
import verifiedLineups from './data/trophy-lineups.json';
import {nightShiftTitles} from './night-shift-standings';
import {teamSlug} from './team-brand';
import {primaryAccount} from './player-accounts';
import {currentRoster} from './team-rosters';
import {tournamentMetadata} from './tournament-tiers';

const cityNeverSleeps = '2026-09-29';
const hosts = {
  nightShift: {name: 'Deadlock Night Shift', logo: 'night-shift-na.webp'},
  jamside: {name: 'jamside', logo: 'jamside.png'},
  polymarket: {name: 'Polymarket', logo: 'polymarket.webp'},
  '1win': {name: '1win', logo: '1win.webp'},
  bubcup: {name: 'BUBCUP', logo: 'bubcup.png'},
  deadlocker: {name: 'Deadlocker', logo: 'deadlocker.png'},
};

export type Trophy = {
  team: string;
  event: string;
  date: string;
  sourceUrl: string;
  tier?: string;
  host: (typeof hosts)[keyof typeof hosts];
};

const historicLineups: Readonly<Partial<Record<string, {accountIds: number[]; sourceUrl: string}>>> = verifiedLineups;
const tierPages: Readonly<Partial<Record<string, string>>> = {
  '1win Tourney #03': '1win_tourney_deadlock/03',
  '1win Tourney #04': '1win_tourney_deadlock/04',
  'BUBCUP Invitational · October 2026': 'BUBCUP/2026/October',
};

function trophyTier(event: string, sourceUrl: string) {
  const nightShift = /^Night Shift #(\d+) · (NA|EU)$/.exec(event);
  const page = nightShift ? `Deadlock_Night_Shift/${nightShift[1]}/${nightShift[2]}` : tierPages[event];
  return tournamentMetadata(page ? `https://liquipedia.net/deadlock/${page}` : sourceUrl).tier;
}

const tournamentGames = new Map(events.map(game => [game.id, game]));
const supplementalGames = new Map(competitiveGames.filter(game => game.kind === 'pro').map(game => [game.id, game]));

const seriesByWinner = new Map<string, string[]>();
for (const game of events) {
  const {event} = game;
  if (event.stage !== 'Finals') continue;
  const key = `Night Shift #${event.edition} · ${event.region}:${teamSlug(event.winnerName)}`;
  const games = seriesByWinner.get(key) ?? [];
  games.push(game.id);
  seriesByWinner.set(key, games);
}

const knownFinals = verifiedSeries.filter(series => /(?:^| )Finals$/.test(series.stage));
for (const series of knownFinals) {
  const event = series.stage.startsWith('NA ') ? `${series.event} · NA` : series.event;
  const key = `${event}:${teamSlug(series.winner)}`;
  if (!seriesByWinner.has(key)) seriesByWinner.set(key, series.matches);
}

const titleResults = [
  ...nightShiftTitles.map(({region, edition, name, url, date}) =>
    ({team: name, event: `Night Shift #${edition} · ${region}`, date, sourceUrl: url, host: hosts.nightShift})),
  ...knownFinals.filter(series => series.event.startsWith('JAMRAVE'))
    .map(({winner, event, date, sourceUrl}) => ({team: winner, event, date, sourceUrl, host: hosts.jamside})),
  ...verifiedTrophies.map(result => ({...result, host: {
    'Polymarket Tournament #01': hosts.polymarket,
    '1win Tourney #04': hosts['1win'],
    '1win Tourney #03': hosts['1win'],
    'BUBCUP Invitational · October 2026': hosts.bubcup,
    'Deadlocker Roster Royale': hosts.deadlocker,
  }[result.event]})),
];

const awarded = new Map<string, {trophy: Trophy; core: number[]}>();
for (const {date, event, host, team, sourceUrl} of titleResults) {
  if (!date || date <= cityNeverSleeps || !host) continue;
  const key = `${event}:${teamSlug(team)}`;
  if (awarded.has(key)) continue;
  const roster = new Set(currentRoster(team).flatMap(player => player.accountId ? [primaryAccount(player.accountId)] : []));
  const clincher = (seriesByWinner.get(key) ?? []).flatMap(id => {
    const game = tournamentGames.get(id) ?? supplementalGames.get(id);
    if (!game || (game.winner !== 0 && game.winner !== 1)) return [];
    const winner = game.event.teamNames[game.winner];
    if (!winner || teamSlug(winner) !== teamSlug(team)) return [];
    return [{game, side: game.winner}];
  }).sort((a, b) => b.game.startTime - a.game.startTime)[0];
  const historic = historicLineups[event];
  const lineup = clincher
    ? clincher.game.players.flatMap(player => player.team === clincher.side && player.accountId ? [player.accountId] : [])
    : historic?.accountIds ?? [];
  const core = [...new Set(lineup.map(primaryAccount).filter(id => roster.has(id)))];
  if (core.length < 4) continue;
  awarded.set(key, {trophy: {team, event, date, host, tier: trophyTier(event, sourceUrl),
    sourceUrl: clincher ? sourceUrl : historic?.sourceUrl ?? sourceUrl}, core});
}

const newestFirst = [...awarded.values()].sort((a, b) => b.trophy.date.localeCompare(a.trophy.date));
export function teamTrophies(slug: string) {
  return newestFirst.flatMap(({trophy}) => teamSlug(trophy.team) === slug ? [trophy] : []);
}

export function playerTrophies(accountId: number) {
  const account = primaryAccount(accountId);
  return newestFirst.flatMap(({trophy, core}) => core.includes(account) ? [trophy] : []);
}
