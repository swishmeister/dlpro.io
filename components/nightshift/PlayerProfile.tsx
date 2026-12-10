'use client';

import {useState, type CSSProperties} from 'react';
import {X} from 'lucide-react';
import type {HistoryMatch, PlayerHistory} from '@/lib/player-history';
import {rankedInventoryAt} from '@/lib/ranked';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {NationalityFlags, RegionBadge} from './ArchiveBadges';
import CompetitiveMatchCard from './CompetitiveMatchCard';
import MatchCard from './MatchCard';
import NameFilter from './NameFilter';
import MultiSelect, {TierMultiSelect} from './MultiSelect';
import FilterMenu, {FilterMenuRow} from './FilterMenu';
import {kindOptions, noProFilter, regionOptions, type MatchKind, type ProFilter} from '@/lib/draft-filters';
import {TeamName} from './TeamIdentity';

const pageSize = 20;
/* Titles shown as chips across the top of the profile before "+N more". */
const trophyChips = 6;
const chipDate = new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric'});
const filters = [
  {id: 'all', label: 'All matches'},
  {id: 'ranked', label: 'Ranked'},
  {id: 'pro', label: 'Pro'},
] as const;
type MatchFilter = typeof filters[number]['id'];
type ProMatch = Exclude<HistoryMatch, {kind: 'ranked'}>;
/** The Pro tab's filters: the hero page's pro filters plus series (series ids; official games only). */
type ProfileProFilter = ProFilter & {series: string[] | null};
const seriesId = (match: ProMatch) => match.event.series?.id ?? match.matchId;
/** A choice later filters have ruled out is dropped; if none of it is left, that filter goes back to all. */
const kept = (selected: string[] | null, ids: string[]) => {
  if (!selected?.length) return selected;
  const still = selected.filter(id => ids.includes(id));
  return still.length ? still : null;
};
const countBy = (list: ProMatch[], key: (match: ProMatch) => string) => {
  const counts = new Map<string, number>();
  for (const match of list) counts.set(key(match), (counts.get(key(match)) ?? 0) + 1);
  return counts;
};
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
    healing={game.match.healing ?? null}
    details={{kind: 'ranked', skills: game.match.build.skills}}
    detailSource={{kind: 'ranked', match: game.match}}
    items={rankedInventoryAt(game.match)}/>;
}

export default function PlayerProfile({player, initialHero, initialType, initialSeries = null}: {
  player: PlayerHistory; initialHero: string; initialType: MatchFilter;
  /** Series ids the Pro tab opens on (from a series' player list). */
  initialSeries?: string[] | null;
}) {
  const [proFilter, setProFilter] = useState<ProfileProFilter>({...noProFilter, series: initialSeries});
  const [filter, setFilter] = useState<MatchFilter>(initialType);
  const [hero, setHero] = useState(initialHero);
  /** Chosen patches; null for all. The current patch (first in the list) by default. */
  const defaultPatches = player.patches[0] ? [player.patches[0].id] : null;
  // Opened on a series (from a series' player list), every patch shows, so the series' games aren't hidden.
  const [patches, setPatches] = useState<string[] | null>(initialSeries?.length ? null : defaultPatches);
  const [limit, setLimit] = useState(pageSize);
  const [showAllTrophies, setShowAllTrophies] = useState(false);
  const {matches, rank} = player;
  const ranked = matches.filter(match => match.kind === 'ranked');
  const pro = matches.filter(match => match.kind !== 'ranked');
  const heroes = heroHistory(matches);
  const heroChoices = heroes.map(({hero: entry}) => ({...entry, icon: heroMinimapIcon(entry.id, entry.image)}))
    .sort((a, b) => a.name.localeCompare(b.name));
  const heroName = heroChoices.find(choice => String(choice.id) === hero)?.name;
  const filtered = {all: matches, ranked, pro};
  const inHeroAndPatch = (match: HistoryMatch) => (!hero || String(match.hero.id) === hero) && (!patches || patches.includes(player.matchPatch[match.id]));

  // Pro tab filters, each offering only what the ones before it leave: match type, region, tier, tournament, series,
  // team. Region, tier and tournament only narrow official games (scrims have none); a chosen series shows just its games.
  const proBase = pro.filter(inHeroAndPatch) as ProMatch[];
  const isOfficial = (match: ProMatch) => match.kind === 'pro';
  const byKind = proBase.filter(match => !proFilter.kinds || proFilter.kinds.includes(match.kind));
  const regionCounts = countBy(byKind.filter(isOfficial), match => match.event.region ?? '');
  const byRegion = byKind.filter(match => !isOfficial(match) || !proFilter.regions || proFilter.regions.includes(match.event.region ?? ''));
  const tierCounts = Object.fromEntries(countBy(byRegion.filter(isOfficial), match => match.eventTier ?? ''));
  const byTier = byRegion.filter(match => !isOfficial(match) || !proFilter.tiers || proFilter.tiers.includes(match.eventTier ?? ''));
  const eventCounts = countBy(byTier.filter(isOfficial), match => match.event.name);
  const events = kept(proFilter.events, [...eventCounts.keys()]);
  const byEvent = byTier.filter(match => !isOfficial(match) || !events || events.includes(match.event.name));
  const seriesCounts = countBy(byEvent.filter(isOfficial), seriesId);
  const seriesLabels = new Map(byEvent.filter(isOfficial).map(match => [seriesId(match),
    `${(match.event.series?.teams ?? [match.team, match.opponent]).join(' vs ')} · ${match.event.stage} · ${match.event.name}`]));
  const series = kept(proFilter.series, [...seriesCounts.keys()]);
  const bySeries = byEvent.filter(match => !series || (isOfficial(match) && series.includes(seriesId(match))));
  const teamCounts = countBy(bySeries, match => match.team);
  const teamIds = [...teamCounts.keys()].sort((a, b) => a.localeCompare(b));
  const shownPro: ProfileProFilter = {...proFilter, events, series, teams: kept(proFilter.teams, teamIds)};
  const proGames = bySeries.filter(match => !shownPro.teams || shownPro.teams.includes(match.team));
  const changePro = (next: Partial<ProfileProFilter>) => {setProFilter({...shownPro, ...next}); reset();};
  const officialFilters = !shownPro.kinds || shownPro.kinds.includes('pro');
  const proActive = Object.values(shownPro).filter(value => value !== null).length;
  const active = Number(Boolean(hero)) + Number(String(patches) !== String(defaultPatches)) + (filter === 'pro' ? proActive : 0);

  const games = filter === 'pro' ? proGames : filtered[filter].filter(inHeroAndPatch);
  const trophies = showAllTrophies ? player.trophies : player.trophies.slice(0, trophyChips);
  const reset = () => setLimit(pageSize);
  return <main className="player-profile">
    <header className="profile-hero" style={rank ? {'--rank-color': rank.color} as CSSProperties : undefined}>
      {player.trophies.length > 0 && <ul className="profile-trophy-chips" aria-label="Titles won">
        {trophies.map(trophy => <li key={trophy.event}>
          <a href={trophy.sourceUrl} target="_blank" rel="noreferrer"
            title={`${trophy.event}${trophy.tier ? ` · ${trophy.tier}-tier` : ''} · ${chipDate.format(new Date(`${trophy.date}T12:00:00Z`))}`}>
            <img src={`/branding/${trophy.host.logo}`} alt=""/>{trophy.event}
          </a>
        </li>)}
        {player.trophies.length > trophyChips && <li>
          <button type="button" onClick={() => setShowAllTrophies(!showAllTrophies)} aria-expanded={showAllTrophies}>
            {showAllTrophies ? 'Show fewer' : `+${player.trophies.length - trophyChips} more`}
          </button>
        </li>}
      </ul>}
      <div className="profile-hero-identity">
        <div className="profile-hero-text">
          <div className="profile-identity-heading">
            <h1>{player.name}</h1>
            <NationalityFlags nationality={player.nationality}/>
          </div>
          {rank && <p className="profile-rank">
            <img src={rank.emblem} alt=""/>
            <strong>{rank.name} {rank.subrank}</strong>
          </p>}
          {(player.team || player.region) && <div className="profile-banner-team">
            {player.team && <TeamName name={player.team} logo/>}
            {player.region && <RegionBadge region={player.region} showFlags={false}/>}
          </div>}
        </div>
      </div>
      <nav className="profile-tabs" aria-label="Match type">
        {filters.map(({id, label}) => <button type="button" key={id} aria-pressed={filter === id} onClick={() => {
          setFilter(id);
          reset();
        }}>{label}</button>)}
      </nav>
    </header>
    <div className="profile-layout">
      <ProfileOverview matches={games}/>
      <section className="profile-history" aria-labelledby="profile-history-title">
        <header className="profile-history-header">
          <div><h2 id="profile-history-title">Match history</h2><p>{games.length} {games.length === 1 ? 'match' : 'matches'} · newest first</p></div>
          <div className="ranked-filters">
            {/* Hero and patch on every tab; the pro filters join them on the Pro tab. */}
            <FilterMenu active={active}>
              <FilterMenuRow label="Hero">
                <NameFilter label="Hero" allLabel="All heroes" choices={heroChoices} value={hero} onChange={value => {
                  setHero(value);
                  reset();
                }}/>
              </FilterMenuRow>
              <FilterMenuRow label="Patch">
                {/* Any mix of patches, each with this tab's game count for the chosen hero. */}
                <MultiSelect className="multi-select-wide profile-patch patch-filter" label="Filter matches by patch" noun={['patch', 'patches']} selected={patches}
                  options={player.patches.map(option => ({id: option.id, label: option.name,
                    count: filtered[filter].filter(match => (!hero || String(match.hero.id) === hero) && player.matchPatch[match.id] === option.id).length}))}
                  onChange={chosen => {
                    setPatches(chosen);
                    reset();
                  }}/>
              </FilterMenuRow>
              {filter === 'pro' && <>
              <FilterMenuRow label="Match type">
                <MultiSelect label="Filter by officials and scrims" noun={['match type', 'match types']} selected={shownPro.kinds}
                  summary={!shownPro.kinds ? 'Officials & scrims' : undefined}
                  options={kindOptions.map(option => ({...option, count: countBy(proBase, match => match.kind).get(option.id) ?? 0}))}
                  onChange={kinds => changePro({kinds: kinds as MatchKind[] | null})}/>
              </FilterMenuRow>
              {officialFilters && <>
                <FilterMenuRow label="Region">
                  <MultiSelect label="Filter official matches by region" noun={['region', 'regions']} selected={shownPro.regions}
                    options={regionOptions.map(option => ({...option, count: regionCounts.get(option.id) ?? 0}))}
                    onChange={regions => changePro({regions})}/>
                </FilterMenuRow>
                <FilterMenuRow label="Tier">
                  <TierMultiSelect label="Filter official matches by tournament tier" selected={shownPro.tiers} counts={tierCounts}
                    onChange={tiers => changePro({tiers})}/>
                </FilterMenuRow>
                <FilterMenuRow label="Tournament">
                  <MultiSelect className="multi-select-wide compact-filter" label="Filter official matches by tournament" noun={['tournament', 'tournaments']}
                    selected={shownPro.events} options={[...eventCounts].map(([id, count]) => ({id, label: id, count}))}
                    onChange={chosen => changePro({events: chosen})}/>
                </FilterMenuRow>
                {/* Series once tournaments are chosen, when only one tournament is left, or when a series is already chosen. */}
                {Boolean(shownPro.events?.length || eventCounts.size === 1 || shownPro.series) && <FilterMenuRow label="Series">
                  <MultiSelect className="multi-select-wide" label="Filter official matches by series" noun={['series', 'series']}
                    selected={shownPro.series} options={[...seriesCounts].map(([id, count]) => ({id, label: seriesLabels.get(id) ?? id, count}))}
                    onChange={chosen => changePro({series: chosen})}/>
                </FilterMenuRow>}
              </>}
              {teamIds.length > 1 && <FilterMenuRow label="Team">
                <MultiSelect className="multi-select-wide" label="Filter pro matches by team" noun={['team', 'teams']}
                  selected={shownPro.teams} options={teamIds.map(id => ({id, label: id, count: teamCounts.get(id)}))}
                  onChange={teams => changePro({teams})}/>
              </FilterMenuRow>}
              </>}
              <button type="button" className="draft-clear filter-menu-clear" disabled={!active} onClick={() => {
                setHero('');
                setPatches(defaultPatches);
                changePro({...noProFilter, series: null});
              }}>
                <X size={14} aria-hidden="true"/>Reset filters
              </button>
            </FilterMenu>
          </div>
        </header>
        {games.length
          ? <ul className="profile-history-list match-card-list">
            {games.slice(0, limit).map(game => <li key={game.id}>
              <HistoryCard game={game} player={player.name}/>
            </li>)}
          </ul>
          : <p className="empty-state">No matching {filter === 'all' ? '' : `${filter} `}matches{heroName ? ` for ${heroName}` : ''}{patches ? ` on ${patches.length === 1 ? 'this patch' : 'these patches'}` : ''}.</p>}
        {limit < games.length && <button className="secondary ranked-more-button" type="button" onClick={() => setLimit(limit + pageSize)}>Show more matches</button>}
      </section>
    </div>
  </main>;
}
