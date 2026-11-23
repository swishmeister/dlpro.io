'use client';

import {useState} from 'react';
import {ArrowLeft} from 'lucide-react';
import type {HistoryMatch, PlayerHistory} from '@/lib/player-history';
import {rankedInventoryAt} from '@/lib/ranked';
import {tournamentLogo} from '@/lib/tournament';
import MatchCard from './MatchCard';

const pageSize = 20;
const filters = [
  {id: 'all', label: 'All matches'},
  {id: 'ranked', label: 'Ranked'},
  {id: 'pro', label: 'Pro'},
] as const;
type MatchFilter = typeof filters[number]['id'];
function heroHistory(matches: HistoryMatch[]) {
  const heroes = new Map<number, {hero: HistoryMatch['hero']; games: number; wins: number; scored: number}>();
  for (const {hero, won} of matches) {
    const record = heroes.get(hero.id) ?? {hero, games: 0, wins: 0, scored: 0};
    record.games++;
    if (won !== null) {
      record.scored++;
      if (won) record.wins++;
    }
    heroes.set(hero.id, record);
  }
  return [...heroes.values()].sort((a, b) => b.games - a.games || b.wins - a.wins || a.hero.name.localeCompare(b.hero.name));
}

function ProfileOverview({matches}: {matches: HistoryMatch[]}) {
  const wins = matches.filter(match => match.won === true).length;
  const losses = matches.filter(match => match.won === false).length;
  const scored = wins + losses;
  const withKda = matches.filter(match => match.kda.every(value => value !== null));
  const totals = withKda.reduce(([kills, deaths, assists], match) => {
    const [k, d, a] = match.kda;
    return [kills + (k ?? 0), deaths + (d ?? 0), assists + (a ?? 0)];
  }, [0, 0, 0]);
  const heroes = heroHistory(matches).slice(0, 5);
  return <aside className="profile-sidebar" aria-label="Player overview">
    <section className="profile-panel">
      <h2>Overview</h2>
      <dl className="profile-summary">
        <div><dt>Matches</dt><dd>{matches.length}</dd></div>
        <div><dt>Win rate</dt><dd>{scored ? `${Math.round(wins * 100 / scored)}%` : '—'}</dd></div>
        <div><dt>Record</dt><dd>{wins} W · {losses} L</dd></div>
        <div><dt>Avg. K / D / A</dt><dd>{withKda.length ? totals.map(total => (total / withKda.length).toFixed(1)).join(' / ') : '—'}</dd></div>
      </dl>
    </section>
    {heroes.length > 0 && <section className="profile-panel">
      <h2>Most played heroes</h2>
      <ul className="profile-hero-list">
        {heroes.map(({hero, wins, games, scored}) => <li key={hero.id}>
          <img className="ranked-portrait" src={hero.image} alt="" loading="lazy"/>
          <span><strong>{hero.name}</strong><small>{games} {games === 1 ? 'match' : 'matches'}</small></span>
          <span className="profile-hero-winrate">{scored ? `${Math.round(wins * 100 / scored)}% WR` : '—'}</span>
        </li>)}
      </ul>
    </section>}
  </aside>;
}

function HistoryCard({game, player, accountId}: {
  game: HistoryMatch; player: string; accountId: number;
}) {
  const details = game.kind === 'pro' ? {
    kind: 'pro' as const, event: game.event.name, logo: tournamentLogo(game.event.name),
    context: `${game.team} vs ${game.opponent} · ${game.event.stage} · Game ${game.event.game || 1}`,
  } : {kind: 'ranked' as const, skills: game.match.build.skills};
  return <MatchCard matchId={game.kind === 'pro' ? game.matchId : game.match.matchId}
    hero={game.hero} player={player} won={game.won} playedAt={game.playedAt} duration={game.duration}
    mvp={game.kind === 'pro' ? game.mvp : game.match.mvp}
    kda={game.kda} netWorth={game.netWorth} heroDamage={game.heroDamage}
    objectiveDamage={game.objectiveDamage} topObjectiveDamage={game.topObjectiveDamage} leadingStats={game.leadingStats} details={details}
    detailSource={game.kind === 'pro'
      ? {kind: 'pro', matchId: game.matchId, accountId, url: game.detailUrl, duration: game.duration, teamNames: [game.event.teamNames[0], game.event.teamNames[1]]}
      : {kind: 'ranked', match: game.match}}
    healing={game.kind === 'pro' ? game.build?.healing : undefined}
    items={game.kind === 'pro' ? game.build?.items : rankedInventoryAt(game.match)}/>;
}

export default function PlayerProfile({player}: {player: PlayerHistory}) {
  const [filter, setFilter] = useState<MatchFilter>('all');
  const [limit, setLimit] = useState(pageSize);
  const {matches} = player;
  const ranked = matches.filter(match => match.kind === 'ranked');
  const pro = matches.filter(match => match.kind === 'pro');
  const favorite = heroHistory(matches)[0]?.hero;
  const filtered = {all: matches, ranked, pro};
  const games = filtered[filter];
  return <main className="player-profile">
    <a className="profile-back" href="/"><ArrowLeft size={16} aria-hidden="true"/>Player search</a>
    <section className="section-banner profile-banner">
      {favorite && <img className="profile-banner-art" src={favorite.image} alt=""/>}
      <div className="profile-banner-identity">
        <div><p className="section-kicker">Player profile</p><h1>{player.name}</h1><p>{ranked.length} ranked · {pro.length} pro</p></div>
      </div>
    </section>
    <div className="profile-layout">
      <ProfileOverview matches={games}/>
      <section className="profile-history" aria-labelledby="profile-history-title">
        <header className="profile-history-header">
          <div><h2 id="profile-history-title">Match history</h2><p>{games.length} {games.length === 1 ? 'match' : 'matches'} · newest first</p></div>
          <div className="profile-filters" role="group" aria-label="Match type">
            {filters.map(({id, label}) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => {
              setFilter(id);
              setLimit(pageSize);
            }}>{label}</button>)}
          </div>
        </header>
        {games.length
          ? <ul className="profile-history-list match-card-list">
            {games.slice(0, limit).map(game => <li key={game.id}>
              <HistoryCard game={game} player={player.name} accountId={player.id}/>
            </li>)}
          </ul>
          : <p className="empty-state">No {filter === 'pro' ? 'pro' : 'ranked'} matches in the downloaded history.</p>}
        {limit < games.length && <button className="secondary ranked-more-button" type="button" onClick={() => setLimit(limit + pageSize)}>Show more matches</button>}
      </section>
    </div>
  </main>;
}
