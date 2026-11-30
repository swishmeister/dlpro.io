import type {ReactNode} from 'react';
import {ChevronDown, Layers} from 'lucide-react';
import {heroMinimapIcon} from '@/lib/hero-portraits';
import {heroTrendRules, rankHeroTiers, type HeroTrend, type RankedHero} from '@/lib/ranked';
import {winRateColor} from '@/lib/win-rate-color';

const count = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', {style: 'percent', maximumFractionDigits: 2});
const {winRateWeight, recentPresenceWeight, overallPresenceWeight, recentMatchFraction} = heroTrendRules;

export default function HeroTierList({trends, heroes, patch, patchSelect, matchTotal}: {
  trends: HeroTrend[];
  heroes: RankedHero[];
  patch: string;
  patchSelect: ReactNode;
  matchTotal: number;
}) {
  const tiers = rankHeroTiers(trends, heroes);

  return <section className="ranked-tier-list" aria-labelledby="ranked-tier-title">
    <header className="ranked-tier-header">
      <div className="ranked-section-icon" aria-hidden="true"><Layers size={20}/></div>
      <div className="ranked-tier-heading">
        <h2 id="ranked-tier-title">Hero tier list</h2>
        <div className="ranked-tier-meta">
          <p>{count.format(matchTotal)} ranked {matchTotal === 1 ? 'match' : 'matches'} · Based on Trending</p>
          <details className="ranked-tier-method">
            <summary>How tier ranking works <ChevronDown size={14} aria-hidden="true"/></summary>
            <div className="ranked-tier-method-panel">
              <p>The Trending score combines <strong>{winRateWeight}% win rate</strong>,{' '}
                <strong>{recentPresenceWeight}% recent pick rate</strong>, and <strong>{overallPresenceWeight}% overall pick rate</strong>.</p>
              <p>Recent picks come from the newest {percent.format(recentMatchFraction)} of matches in each patch.
                Each pick rate is scaled to the most-picked hero in that group of matches.</p>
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
            {entries.map(({hero, games, winRate, presence}) => <li key={hero.id}>
              <a className="ranked-tier-hero" href={`/heroes/${hero.id}?patch=${encodeURIComponent(patch)}`}>
                <span className="ranked-tier-hero-name">
                  {hero.image && <img className="ranked-minimap-icon" src={heroMinimapIcon(hero.id, hero.image)}
                    width={34} height={34} alt="" decoding="async"/>}
                  <span><strong>{hero.name}</strong><small>{count.format(games)} {games === 1 ? 'pick' : 'picks'}</small></span>
                </span>
                <span className="ranked-tier-stats">
                  <span><strong style={{color: winRateColor(winRate)}}>{winRate === null ? '—' : percent.format(winRate)}</strong> Win rate</span>
                  <span><strong>{percent.format(presence)}</strong> Presence</span>
                </span>
              </a>
            </li>)}
          </ul>}
        </div>
      </section>)}
    </div> : <div className="ranked-empty"><strong>No ranked matches for this patch yet.</strong></div>}
  </section>;
}
