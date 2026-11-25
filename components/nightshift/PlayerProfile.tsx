'use client';

import {useState} from 'react';
import {ArrowLeft} from 'lucide-react';
import type {HistoryMatch, PlayerHistory} from '@/lib/player-history';
import {rankedInventoryAt} from '@/lib/ranked';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {NationalityFlags, RegionBadge} from './ArchiveBadges';
import CompetitiveMatchCard from './CompetitiveMatchCard';
import MatchCard from './MatchCard';
import NameFilter from './NameFilter';
import {TeamName} from './TeamIdentity';
import TrophyCabinet from './TrophyCabinet';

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

function HistoryCard({game, player}: {game: HistoryMatch; player: string}) {
  if (game.kind !== 'ranked') return <CompetitiveMatchCard game={game} profileName={player}/>;
  return <MatchCard matchId={game.match.matchId}
    hero={game.hero} player={player} won={game.won} playedAt={game.playedAt} duration={game.duration} mvp={game.match.mvp}
    kda={game.kda} netWorth={game.netWorth} heroDamage={game.heroDamage}
    objectiveDamage={game.objectiveDamage} topObjectiveDamage={game.topObjectiveDamage} leadingStats={game.leadingStats}
    details={{kind: 'ranked', skills: game.match.build.skills}}
    detailSource={{kind: 'ranked', match: game.match}}
    items={rankedInventoryAt(game.match)}/>;
}

export default function PlayerProfile({player, initialHero, initialType}: {
  player: PlayerHistory; initialHero: string; initialType: MatchFilter;
}) {
  const [filter, setFilter] = useState<MatchFilter>(initialType);
  const [hero, setHero] = useState(initialHero);
  const [limit, setLimit] = useState(pageSize);
  const {matches} = player;
  const ranked = matches.filter(match => match.kind === 'ranked');
  const pro = matches.filter(match => match.kind !== 'ranked');
  const heroes = heroHistory(matches);
  const favorite = heroes[0]?.hero;
  const heroChoices = heroes.map(({hero: entry}) => ({...entry, icon: heroMinimapIcon(entry.id, entry.image)}))
    .sort((a, b) => a.name.localeCompare(b.name));
  const heroName = heroChoices.find(choice => String(choice.id) === hero)?.name;
  const filtered = {all: matches, ranked, pro};
  const games = filtered[filter].filter(match => !hero || String(match.hero.id) === hero);
  return <main className="player-profile">
    <a className="profile-back" href="/"><ArrowLeft size={16} aria-hidden="true"/>Player search</a>
    <section className="section-banner profile-banner">
      {favorite && <img className="profile-banner-art" src={favorite.image} alt=""/>}
      <div className="profile-banner-identity">
        <div>
          <div className="profile-identity-heading">
            <h1>{player.name}</h1>
            <NationalityFlags nationality={player.nationality}/>
          </div>
          {(player.team || player.region) && <div className="profile-banner-team">
            {player.team && <TeamName name={player.team} logo/>}
            {player.region && <RegionBadge region={player.region} showFlags={false}/>}
          </div>}
          <p>{ranked.length} ranked · {pro.length} pro</p>
        </div>
      </div>
    </section>
    <TrophyCabinet trophies={player.trophies}/>
    <div className="profile-layout">
      <ProfileOverview matches={games}/>
      <section className="profile-history" aria-labelledby="profile-history-title">
        <header className="profile-history-header">
          <div><h2 id="profile-history-title">Match history</h2><p>{games.length} {games.length === 1 ? 'match' : 'matches'} · newest first</p></div>
          <div className="ranked-filters">
            <NameFilter label="Hero" allLabel="All heroes" choices={heroChoices} value={hero} onChange={value => {
              setHero(value);
              setLimit(pageSize);
            }}/>
            <div className="profile-filters" role="group" aria-label="Match type">
              {filters.map(({id, label}) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => {
                setFilter(id);
                setLimit(pageSize);
              }}>{label}</button>)}
            </div>
          </div>
        </header>
        {games.length
          ? <ul className="profile-history-list match-card-list">
            {games.slice(0, limit).map(game => <li key={game.id}>
              <HistoryCard game={game} player={player.name}/>
            </li>)}
          </ul>
          : <p className="empty-state">No matching {filter === 'all' ? '' : `${filter} `}matches{heroName ? ` for ${heroName}` : ''}.</p>}
        {limit < games.length && <button className="secondary ranked-more-button" type="button" onClick={() => setLimit(limit + pageSize)}>Show more matches</button>}
      </section>
    </div>
  </main>;
}
