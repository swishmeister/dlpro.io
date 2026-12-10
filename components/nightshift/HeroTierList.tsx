import {ChevronDown} from 'lucide-react';
import type {ReactNode} from 'react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {heroTierRules, heroTrendRules, proTrendRules, rankHeroTiers, type HeroTrend, type RankedHero} from '@/lib/ranked';
import {winRateColor} from '@/lib/win-rate-color';

const count = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 1});
/** Card stats always show one decimal so values line up from card to card. */
const statPercent = new Intl.NumberFormat('en-US', {style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1});
const {tierShares} = heroTierRules;

export default function HeroTierList({trends, heroes, patch, patchSelect, matchTotal, banMatchTotal, sample = 'ranked'}: {
  trends: HeroTrend[];
  heroes: RankedHero[];
  patch: string;
  patchSelect: ReactNode;
  matchTotal: number;
  /** Matches in the selection whose bans are known. */
  banMatchTotal: number;
  /** Which matches the list is built from, for its wording. */
  sample?: 'ranked' | 'pro';
}) {
  const rules = sample === 'pro' ? proTrendRules : heroTrendRules;
  const {winRateWeight, pickRateWeight, banRateWeight, recentMatchFraction, winRatePriorGames, minimumBanMatches, countBans, unpickedTier, minimumPicks} = rules;
  const tiers = rankHeroTiers(trends, heroes, rules);
  const banCounts = new Map(trends.map(trend => [trend.hero.id, trend.bans]));
  const usesBans = banMatchTotal >= minimumBanMatches;

  return <section className="ranked-tier-list" aria-labelledby="ranked-tier-title">
    <header className="ranked-tier-header">
      <div className="ranked-tier-heading">
        <h2 id="ranked-tier-title">Hero tier list</h2>
        <div className="ranked-tier-meta">
          <p>{count.format(matchTotal)} {sample} {matchTotal === 1 ? 'match' : 'matches'}{sample === 'ranked' && ' · Based on Trending'}</p>
          <details className="ranked-tier-method">
            <summary>How tier ranking works <ChevronDown size={14} aria-hidden="true"/></summary>
            <div className="ranked-tier-method-panel">
              {sample === 'pro' && usesBans
                ? <p>The tier score combines <strong>{banRateWeight}% ban rate</strong>, <strong>{pickRateWeight}% pick rate</strong>,
                  and <strong>{winRateWeight}% win rate</strong>.
                  {' '}Each is compared with the average hero, so the percentages are how much each one counts.</p>
                : <p>The {sample === 'ranked' ? 'Trending' : 'tier'} score combines <strong>{winRateWeight}% win rate</strong>,{' '}
                {usesBans
                  ? <><strong>{pickRateWeight}% pick rate</strong>, and <strong>{banRateWeight}% ban rate</strong>.</>
                  : <><strong>{pickRateWeight + banRateWeight}% pick rate</strong>.</>}
                {' '}Each is compared with the average hero, so the percentages are how much each one counts.</p>}
              <p>Win rate is scored as if each hero had {winRatePriorGames} extra games at the average win rate. A strong
                record over many games ranks above the same record over a few, and a short hot streak can’t carry a hero.
                Pick rate leans on the newest {percent.format(recentMatchFraction)} of matches in each patch.</p>
              <p>Ban rate is the share of matches with known bans that banned the hero
                ({count.format(banMatchTotal)} of {count.format(matchTotal)} here).
                {!usesBans && <> It needs at least {minimumBanMatches} such matches to count, so pick rate takes its share for now.</>}</p>
              <p>Heroes with at least {minimumPicks} {countBans ? 'picks and bans combined' : 'picks'} are ranked by that score: the top {percent.format(tierShares.S)} are{' '}
                <strong>S</strong>, the next {percent.format(tierShares.A)} <strong>A</strong>, the next{' '}
                {percent.format(tierShares.B)} <strong>B</strong>, the next {percent.format(tierShares.C)} <strong>C</strong>,
                and the bottom {percent.format(tierShares.D)} <strong>D</strong>.{' '}
                {unpickedTier === 'U'
                  ? <><strong>U</strong> heroes are unranked: they weren’t picked, or have too few appearances to rank.</>
                  : <><strong>F</strong> heroes weren’t {countBans ? 'picked or banned' : 'picked'}
                    {' '}and <strong>U</strong> heroes have too few {countBans ? 'appearances' : 'picks'} to rank.</>}</p>
              {sample === 'pro' && <p>Bans count most because a ban is a team spending a draft slot to deny a hero: the
                clearest sign of what pros fear. A hero banned in most games ranks high even if it is rarely picked.</p>}
              <p>When pros keep picking a hero, it suggests they see that hero as strong and value what they bring to a team.</p>
            </div>
          </details>
        </div>
      </div>
      {patchSelect}
    </header>
    {tiers.length ? <div className="ranked-tier-rows">
      {tiers.map(({tier, heroes: entries}) => <section className="ranked-tier-row" data-tier={tier} key={tier}>
        <h3 className="ranked-tier-badge"><span className="sr-only">Tier </span>{tier}</h3>
        <div className="ranked-tier-content">
          {entries.length > 0 && <ul className="ranked-tier-heroes">
            {entries.map(({hero, games, winRate, presence, banRate}) => <li key={hero.id}>
              <a className="ranked-tier-hero" href={`/heroes/${hero.id}?patch=${encodeURIComponent(patch)}`}>
                <span className="ranked-tier-hero-name">
                  {hero.image && <img className="ranked-minimap-icon" src={heroMinimapIcon(hero.id, hero.image)}
                    width={34} height={34} alt="" decoding="async"/>}
                  <span><strong title={hero.name}>{hero.name}</strong><small>{sample === 'pro'
                    ? <>{count.format(games)} {games === 1 ? 'pick' : 'picks'}
                      {usesBans && <> · {count.format(banCounts.get(hero.id) ?? 0)} {banCounts.get(hero.id) === 1 ? 'ban' : 'bans'}</>}</>
                    : <>{count.format(games)} {games === 1 ? 'pick' : 'picks'}</>}</small></span>
                </span>
                {games === 0 && !banRate
                  ? <p className="ranked-tier-unpicked">Not picked</p>
                  : <dl className="ranked-tier-stats">
                    <div title="Win rate">
                      <dt><span aria-hidden="true">Win</span><span className="sr-only">Win rate</span></dt>
                      <dd style={{color: winRate === null || games === 0 ? undefined : winRateColor(winRate)}}>{winRate === null || games === 0 ? '—' : statPercent.format(winRate)}</dd>
                    </div>
                    <div title="Pick rate: share of matches with this hero">
                      <dt><span aria-hidden="true">Pick</span><span className="sr-only">Pick rate</span></dt>
                      <dd>{statPercent.format(presence)}</dd>
                    </div>
                    {usesBans && <div title="Ban rate: share of matches with known bans that banned this hero">
                      <dt><span aria-hidden="true">Ban</span><span className="sr-only">Ban rate</span></dt>
                      <dd>{banRate === null ? '—' : statPercent.format(banRate)}</dd>
                    </div>}
                  </dl>}
              </a>
            </li>)}
          </ul>}
        </div>
      </section>)}
    </div> : <div className="ranked-empty"><strong>No {sample} matches for this patch yet.</strong></div>}
  </section>;
}
