'use client';

import {useCallback, useEffect, useId, useRef, useState, type CSSProperties} from 'react';
import {ChevronDown, ChevronRight, Crown} from 'lucide-react';
import type {BuildHistory} from '@/lib/deadlock-build-code';
import {heroPortrait} from '@/lib/hero-portraits';
import type {LeaderStat} from '@/lib/match-leaders.mjs';
import type {RankedHero, RankedSkill} from '@/lib/ranked';
import {ItemTile, type ShopItem} from './ItemTimeline';
import InlineMatchScoreboard, {type MatchDetailSource} from './InlineMatchScoreboard';
import PlayerNameLink from './PlayerNameLink';
import CopyBuildButton from './CopyBuildButton';
import MatchStatNumber from './MatchStatNumber';
import {EventTierBadge} from './ArchiveBadges';
import {MvpPortraitFire} from './MvpFire';

const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const exact = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'America/New_York'});
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
function assignPortraitMotion(portrait: HTMLImageElement | null) {
  if (portrait && !portrait.dataset.motion) {
    portrait.dataset.motion = Math.random() < 0.5 ? 'slide-left' : 'slide-right';
  }
}

type MatchCardProps = {
  matchId: string;
  hero: RankedHero;
  player: string;
  accountId?: number | null;
  won: boolean | null;
  mvp?: boolean;
  playedAt?: string;
  duration: number;
  kda: [number | null, number | null, number | null];
  netWorth: number | null;
  heroDamage: number | null;
  objectiveDamage: number | null;
  topObjectiveDamage: number | null;
  leadingStats?: LeaderStat[];
  healing?: number | null;
  items?: ShopItem[];
  buildHistory?: BuildHistory;
  compact?: boolean;
  detailSource?: MatchDetailSource;
  details: {kind: 'ranked'; skills: RankedSkill[]} | {
    kind: 'pro' | 'scrim'; event: string; context: string; logo?: string; tier?: string;
    /** Tier 3 order, when the saved build has it. */
    skills?: RankedSkill[];
  };
  onOpen?: () => void;
};

export function MatchOutcome({won}: {won: boolean | null}) {
  const outcome = won === null ? 'unscored' : won ? 'win' : 'loss';
  return <span className={`match-outcome ${outcome}`}>{won === null ? 'Unscored' : won ? 'Win' : 'Loss'}</span>;
}

/** A match card's final items: two rows of six, with empty slots drawn for the rest. */
export function MatchItemGrid({items}: {items: ShopItem[]}) {
  return <div className="match-card-item-grid" role="group" aria-label="Final items">
    {Array.from({length: 12}, (_, index) => {
      const item = items[index];
      return item ? <ItemTile item={item} key={index} iconOnly hoverTitle={false}/>
        : <span key={index} className="match-card-empty-item" aria-hidden="true"/>;
    })}
  </div>;
}

function TierThreeOrder({skills}: {skills: RankedSkill[]}) {
  const bySlot = new Map<number, RankedSkill>();
  const upgrades = skills.filter(skill => skill.tier === 3).sort((a, b) => a.time - b.time || a.index - b.index);
  for (const skill of upgrades) {
    if (!bySlot.has(skill.slot)) bySlot.set(skill.slot, skill);
  }
  return <div className="match-stat-tier">
    <dt>Tier 3 order</dt>
    <dd className="match-card-skills">
      {[...bySlot.values()].map((skill, index) => {
        const label = `${index + 1}. ${skill.name} (ability ${skill.slot}) reached tier 3 at ${clock(skill.time)}`;
        return <span key={skill.slot} className="match-card-skill" role="img" aria-label={label}>
          {skill.image ? <img src={skill.image} alt="" loading="lazy"/> : skill.slot}
          <span>{index + 1}</span>
        </span>;
      })}
      {!bySlot.size && 'None'}
    </dd>
  </div>;
}

export default function MatchCard({
  matchId, hero, player, accountId, won, mvp, playedAt, duration, kda, netWorth, heroDamage, objectiveDamage, topObjectiveDamage, leadingStats,
  healing, items, buildHistory, details, onOpen,
  detailSource, compact: compactCard = false,
}: MatchCardProps) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const centerDetails = useCallback(() => {
    const bounds = panel.current?.getBoundingClientRect();
    if (!bounds?.height) return;
    const top = Math.max(16, (window.innerHeight - bounds.height) / 2);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({top: window.scrollY + bounds.top - top, behavior: reduceMotion ? 'instant' : 'smooth'});
  }, []);
  /* The page scrolls once to centre the opened details: when the scoreboard is ready, or after a moment on the
     loading message if it's slow. Centring again when it loaded made the page stop and start, a visible bounce. */
  const centered = useRef(false);
  const centerOnce = useCallback(() => {
    if (centered.current) return;
    centered.current = true;
    centerDetails();
  }, [centerDetails]);
  useEffect(() => {
    if (!expanded) return;
    centered.current = false;
    const slow = setTimeout(centerOnce, 350);
    return () => clearTimeout(slow);
  }, [expanded, centerOnce]);
  const toggleDetails = () => setExpanded(current => !current);
  const outcome = won === null ? 'unscored' : won ? 'win' : 'loss';
  const portrait = heroPortrait(hero.id, hero.image, won);
  const matchDate = playedAt && date.format(new Date(playedAt));
  const buildSource = detailSource?.kind === 'pro' ? detailSource : detailSource?.kind === 'ranked'
    ? {items: detailSource.match.build.items, steps: detailSource.match.build.skills}
    : buildHistory;
  const isLeader = (key: LeaderStat) => leadingStats?.includes(key) ??
    (key === 'objectiveDamage' && objectiveDamage !== null && objectiveDamage > 0 && objectiveDamage === topObjectiveDamage);
  const killsLeader = isLeader('kills');
  const assistsLeader = isLeader('assists');
  const stats: {key: string; label: string; shortLabel?: string; value: number | null; metric: LeaderStat}[] = [
    // Full cards show net worth under the K/D/A instead of in a column of its own.
    ...(compactCard ? [{key: 'souls', label: 'Net worth', value: netWorth, metric: 'netWorth' as const}] : []),
    {key: 'damage', label: 'Hero damage', shortLabel: 'Dmg', value: heroDamage, metric: 'damage'},
    {key: 'objective', label: 'Objective damage', shortLabel: 'Obj dmg', value: objectiveDamage, metric: 'objectiveDamage'},
  ];
  // Every full card has a healing column ("—" when the figure is unknown) so the columns line up down the list.
  if (healing !== undefined || !compactCard) stats.push({key: 'healing', label: 'Healing', value: healing ?? null, metric: 'healing'});

  return <div className="match-card-group">
    <article className={`match-card${compactCard ? ' compact-match-card' : ''}`} data-kind={details.kind}
      data-outcome={outcome} data-mvp={mvp || undefined} data-expanded={expanded} onClick={detailSource ? toggleDetails : onOpen}>
      <span className="match-card-art" aria-hidden="true">
        {mvp && <MvpPortraitFire seed={`${matchId}:${accountId ?? player}`}/>}
        {portrait.src &&<img ref={assignPortraitMotion} className="match-card-portrait" src={portrait.src} alt="" loading="eager"
          style={{'--portrait-size': portrait.scale} as CSSProperties}/>}
      </span>
      {!compactCard && won !== null && <span className="match-card-verdict" data-won={won}>{won ? 'Victory' : 'Defeat'}</span>}
      <div className="match-card-identity">
        <div className="match-card-name">
          <strong><PlayerNameLink accountId={accountId} name={player} onClick={event => event.stopPropagation()}/></strong>
          <span className="match-card-hero-label">
            <a className="match-card-hero-link" href={`/heroes/${hero.id}`} onClick={event => event.stopPropagation()}>{hero.name}</a>
            {mvp && compactCard && <span className="match-card-mvp" title="Most valuable player"><Crown size={14} aria-hidden="true"/>MVP</span>}
          </span>
        </div>
        <div className="match-card-result">
          {compactCard || won === null ? <MatchOutcome won={won}/>
            : <span className="match-card-tags">
              <span className="match-card-kind">{details.kind === 'ranked' ? 'Ranked' : details.kind === 'scrim' ? 'Scrimmage' : 'Pro match'}</span>
              {mvp && <span className="match-card-mvp match-card-mvp-tag" title="Most valuable player"><Crown size={12} aria-hidden="true"/>MVP</span>}
            </span>}
          {!compactCard && <span>{matchDate && <><time dateTime={playedAt}>{matchDate}</time> · </>}{clock(duration)}</span>}
        </div>
      </div>
      <div className="match-card-info">
        {!compactCard && (details.kind !== 'ranked'
          ? <div className="match-card-event">
            {details.logo && <img src={details.logo} alt="" width={24} height={24} loading="lazy"/>}
            {/* The Pro match / Scrimmage and MVP tags sit under the hero name, as on ranked cards. */}
            <span>
              {details.event && <><strong>{details.event}</strong><EventTierBadge tier={details.tier}/></>}
              <small title={details.context}>{details.context}</small>
            </span>
          </div>
          : null)}
        <dl className="match-card-stats">
          <div className="match-stat-kda">
            <dt className="sr-only">K / D / A</dt>
            <dd>
              <MatchStatNumber metric="kills" leading={killsLeader}>{kda[0] ?? '—'}</MatchStatNumber>
              {' '}<span className="match-kda-divider">/</span> <span className="match-kda-deaths">{kda[1] ?? '—'}</span> <span className="match-kda-divider">/</span>{' '}
              <MatchStatNumber metric="assists" leading={assistsLeader}>{kda[2] ?? '—'}</MatchStatNumber>
            </dd>
            {!compactCard && <>
              <dt className="sr-only">Net worth</dt>
              <dd className="match-stat-souls">
                <span className="match-souls-icon" aria-hidden="true"/>
                <MatchStatNumber metric="netWorth" leading={isLeader('netWorth')} title={netWorth == null ? undefined : `${exact.format(netWorth)} souls`}>
                  {netWorth == null ? '—' : compact.format(netWorth)}
                </MatchStatNumber>
              </dd>
            </>}
          </div>
          {stats.map(({key, label, shortLabel, value, metric}) => <div key={key} className={`match-stat-${key}`}>
            <dt className={compactCard ? 'sr-only' : undefined}>{shortLabel ? <abbr title={label}>{shortLabel}</abbr> : label}</dt>
            <dd>
              <MatchStatNumber metric={metric} leading={isLeader(metric)} title={value == null ? undefined : exact.format(value)}>
                {value == null ? '—' : compact.format(value)}
              </MatchStatNumber>
            </dd>
          </div>)}
          {details.skills && <TierThreeOrder skills={details.skills}/>}
        </dl>
      </div>
      <div className="match-card-items">
        {items ? <MatchItemGrid items={items}/> : <span className="match-card-muted">Build unavailable</span>}
      </div>
      <div className="match-card-actions">
        {!detailSource && <button className="match-card-open" type="button" aria-haspopup="dialog" title="Player details"
          aria-label={`View ${player} · ${hero.name} · ${details.kind} match · ${outcome}${matchDate ? ` · ${matchDate}` : ''}`}>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>}
        {detailSource && <button className="match-card-expand" type="button" aria-expanded={expanded} aria-controls={panelId}
          title={expanded ? 'Hide match details' : 'Show match details'}
          aria-label={`${expanded ? 'Hide' : 'Show'} match details · ${hero.name} · match #${matchId}`}
          onClick={event => {event.stopPropagation(); toggleDetails();}}>
          <ChevronDown size={17} aria-hidden="true"/>
        </button>}
        {hero.id > 0 && buildSource && ('url' in buildSource || buildSource.items.length > 0) && <CopyBuildButton iconOnly source={buildSource}
          identity={{matchId, heroId: hero.id, heroName: hero.name, playerName: player}}/>}
      </div>
    </article>
    {detailSource && <div ref={panel} id={panelId} className="match-inline-scoreboard" hidden={!expanded}>
      {expanded && <InlineMatchScoreboard source={detailSource} onReady={centerOnce}/>}
    </div>}
  </div>;
}
