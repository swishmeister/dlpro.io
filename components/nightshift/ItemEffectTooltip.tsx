'use client';

import type {CSSProperties, ReactElement} from 'react';
import itemEffects from '@/lib/data/item-effects.json';
import {items as catalog} from '@/lib/data/catalog.json';
import BuildTooltip from './BuildTooltip';
import TooltipStatValue, {type TooltipStat} from './TooltipStatValue';

type EffectStat = TooltipStat & {featured?: boolean; tone?: string};
type ItemTooltipText = string | {text: string; tone?: string}[];
type ItemEffects = {
  tier?: number;
  cost?: number;
  upgradesTo?: number[];
  sections: {kind: string; text?: ItemTooltipText; stats?: EffectStat[]}[];
};

export const effectsByItem: Readonly<Record<number, ItemEffects | undefined>> = itemEffects;
const sectionNames: Record<string, string> = {innate: 'Stat bonuses', passive: 'Passive', active: 'Active'};
const items: Readonly<Record<number, {name: string; local_image?: string | null; shop_image_webp?: string | null} | undefined>> = catalog;

export default function ItemEffectTooltip({trigger, effects, name, slot, context, boonPortrait, imbue}: {
  trigger: ReactElement;
  effects: ItemEffects;
  name: string;
  slot: string;
  context: string;
  boonPortrait?: string;
  /** The hero ability this item is imbued to. */
  imbue?: {name: string; image?: string};
}) {
  // Matches the in-game card header: item name, then the soul icon and price.
  return <BuildTooltip trigger={trigger} width={365} className="item-effect-tooltip" category={slot}>
    <header className="effect-tooltip-heading">
      <div>
        <strong>{name}</strong>
        {effects.cost != null && <div className="item-effect-cost">
          <span className="tooltip-stat-icon" data-tone="souls" aria-hidden="true"
            style={{'--stat-icon': 'url("/game/property-icons/icon_soul.svg")'} as CSSProperties}/>
          {effects.cost}<span className="sr-only"> souls</span>
        </div>}
      </div>
    </header>
    {imbue && <section className="effect-tooltip-section item-effect-imbue">
      <h3 className="effect-tooltip-label">Imbued</h3>
      <p>{imbue.image && <img src={imbue.image} alt=""/>}{imbue.name}</p>
    </section>}
    {effects.sections.map(({kind, text, stats}, index) => <section className="effect-tooltip-section" data-effect-kind={kind} key={index}>
      <h3 className="effect-tooltip-label">{sectionNames[kind] ?? 'Effect'}</h3>
      {text && <p className="effect-tooltip-description">
        {typeof text === 'string' ? text : text.map((run, index) => <span key={index} data-tone={run.tone}>{run.text}</span>)}
      </p>}
      {stats?.length ? <dl className="effect-tooltip-metrics">
        {stats.map(({label, featured, tone, ...stat}) => <div data-featured={featured || undefined} data-tone={tone} key={`${label}: ${stat.value}`}>
          <dt>{label}</dt><dd><TooltipStatValue {...stat} boonPortrait={boonPortrait} mutedAffixes/></dd>
        </div>)}
      </dl> : null}
    </section>)}
    {!effects.sections.length && <p className="item-effect-unavailable">Effect details unavailable.</p>}
    {effects.upgradesTo?.length ? <section className="effect-tooltip-section item-effect-upgrades">
      <h3 className="effect-tooltip-label">Upgrades to</h3>
      <ul>
        {effects.upgradesTo.map(id => {
          const upgrade = items[id];
          if (!upgrade) return null;
          const art = upgrade.local_image ?? upgrade.shop_image_webp;
          return <li key={id}>{art && <img src={art} alt=""/>}{upgrade.name}</li>;
        })}
      </ul>
    </section> : null}
    <div className="effect-tooltip-context">{context}</div>
  </BuildTooltip>;
}
