'use client';

import {useCallback, useEffect, useId, useRef, useState} from 'react';
import {ChevronDown, ChevronRight, Crown} from 'lucide-react';
import {heroPortrait} from '@/lib/hero-portraits';
import type {RankedHero, RankedSkill} from '@/lib/ranked';
import {ItemTile, type ShopItem} from './ItemTimeline';
import InlineMatchScoreboard, {type MatchDetailSource} from './InlineMatchScoreboard';
import PlayerNameLink from './PlayerNameLink';

const compact = new Intl.NumberFormat('en-US', {notation: 'compact', maximumFractionDigits: 1});
const exact = new Intl.NumberFormat('en-US');
const date = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'America/New_York'});
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

type MatchCardProps = {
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
  healing?: number | null;
  items?: ShopItem[];
  compact?: boolean;
  detailSource?: MatchDetailSource;
  details: {kind: 'ranked'; skills: RankedSkill[]} | {kind: 'pro'; event: string; context: string; logo?: string};
  onOpen?: () => void;
};

export function MatchOutcome({won}: {won: boolean | null}) {
  const outcome = won === null ? 'unscored' : won ? 'win' : 'loss';
  return <span className={`match-outcome ${outcome}`}>{won === null ? 'Unscored' : won ? 'Win' : 'Loss'}</span>;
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
        return <span key={skill.slot} className="match-card-skill" role="img" aria-label={label} title={label}>
          {skill.image ? <img src={skill.image} alt="" loading="lazy"/> : skill.slot}
          <span>{index + 1}</span>
        </span>;
      })}
      {!bySlot.size && 'None'}
    </dd>
  </div>;
}

export default function MatchCard({
  hero, player, accountId, won, mvp, playedAt, duration, kda, netWorth, heroDamage, healing, items, details, onOpen,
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
  useEffect(() => {
    if (!expanded) return;
    const frame = requestAnimationFrame(centerDetails);
    return () => cancelAnimationFrame(frame);
  }, [expanded, centerDetails]);
  const toggleDetails = () => setExpanded(current => !current);
  const outcome = won === null ? 'unscored' : won ? 'win' : 'loss';
  const portrait = heroPortrait(hero.id, hero.image, won);
  const matchDate = playedAt && date.format(new Date(playedAt));
  const stats = [
    {key: 'kda', label: 'K / D / A', value: null},
    {key: 'souls', label: 'Net worth', value: netWorth},
    {key: 'damage', label: 'Hero damage', value: heroDamage},
  ];
  if (healing !== undefined) stats.push({key: 'healing', label: 'Healing', value: healing});

  return <div className="match-card-group">
    <article className={`match-card${compactCard ? ' compact-match-card' : ''}`} data-kind={details.kind}
      data-outcome={outcome} data-mvp={mvp || undefined} data-expanded={expanded} onClick={detailSource ? toggleDetails : onOpen}>
      <div className="match-card-identity">
        <span className="match-card-art" aria-hidden="true">
          {portrait && <img className="match-card-portrait" src={portrait} alt="" loading="lazy" decoding="async"/>}
        </span>
        <div className="match-card-name">
          <strong><PlayerNameLink accountId={accountId} name={player} onClick={event => event.stopPropagation()}/></strong>
          <span className="match-card-hero-label">
            {hero.name}
            {mvp && <span className="match-card-mvp" title="Most valuable player"><Crown size={14} aria-hidden="true"/>MVP</span>}
          </span>
        </div>
        <div className="match-card-result">
          <MatchOutcome won={won}/>
          {!compactCard && <span>{matchDate && <><time dateTime={playedAt}>{matchDate}</time> · </>}{clock(duration)}</span>}
        </div>
      </div>
      <div className="match-card-info">
        {!compactCard && (details.kind === 'pro'
          ? <div className="match-card-event">
            {details.logo && <img src={details.logo} alt="" width={24} height={24} loading="lazy"/>}
            <span><span className="match-card-kind">Pro match</span><strong>{details.event}</strong><small>{details.context}</small></span>
          </div>
          : <span className="match-card-kind">Ranked</span>)}
        <dl className="match-card-stats">
          {stats.map(({key, label, value}) => <div key={key} className={`match-stat-${key}`}>
            <dt>{key === 'damage' ? <abbr title={label}>Hero dmg</abbr> : label}</dt>
            <dd title={value == null ? undefined : exact.format(value)}>
              {key === 'kda' ? <>{kda[0] ?? '—'} <span className="match-kda-divider">/</span> <span className="match-kda-deaths">{kda[1] ?? '—'}</span> <span className="match-kda-divider">/</span> {kda[2] ?? '—'}</>
                : value == null ? '—' : compact.format(value)}
            </dd>
          </div>)}
          {details.kind === 'ranked' && <TierThreeOrder skills={details.skills}/>}
        </dl>
      </div>
      <div className="match-card-items">
        {items ? <div className="match-card-item-grid" role="group" aria-label="Final items">
          {Array.from({length: 12}, (_, index) => {
            const item = items[index];
            return item ? <ItemTile item={item} key={index} iconOnly/> : <span key={index} className="match-card-empty-item" aria-hidden="true"/>;
          })}
        </div> : <span className="match-card-muted">Build unavailable</span>}
      </div>
      <div className="match-card-actions">
        {!detailSource && <button className="match-card-open" type="button" aria-haspopup="dialog" title="Player details"
          aria-label={`View ${player} · ${hero.name} · ${details.kind} match · ${outcome}${matchDate ? ` · ${matchDate}` : ''}`}>
          <ChevronRight size={17} aria-hidden="true"/>
        </button>}
        {detailSource && <button className="match-card-expand" type="button" aria-expanded={expanded} aria-controls={panelId}
          title={expanded ? 'Hide match details' : 'Show match details'}
          aria-label={`${expanded ? 'Hide' : 'Show'} match details · ${hero.name} · match #${detailSource.kind === 'ranked' ? detailSource.match.matchId : detailSource.matchId}`}
          onClick={event => {event.stopPropagation(); toggleDetails();}}>
          <ChevronDown size={17} aria-hidden="true"/>
        </button>}
      </div>
    </article>
    {detailSource && <div ref={panel} id={panelId} className="match-inline-scoreboard" hidden={!expanded}>
      {expanded && <InlineMatchScoreboard source={detailSource} onReady={centerDetails}/>}
    </div>}
  </div>;
}
