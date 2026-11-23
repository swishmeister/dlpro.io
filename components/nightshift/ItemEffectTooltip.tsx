'use client';

import type {ReactElement} from 'react';
import itemEffects from '@/lib/data/item-effects.json';
import {items as catalog} from '@/lib/data/catalog.json';
import BuildTooltip from './BuildTooltip';

type EffectStat = {label: string; value: string; featured?: boolean};
type ItemEffects = {
  tier?: number;
  cost?: number;
  upgradesTo?: number[];
  sections: {kind: string; text?: string; stats?: EffectStat[]}[];
};

export const effectsByItem: Readonly<Record<number, ItemEffects | undefined>> = itemEffects;
const souls = new Intl.NumberFormat('en-US');
const sectionNames: Record<string, string> = {innate: 'Stat bonuses', passive: 'Passive', active: 'Active'};
const items: Readonly<Record<number, {name: string; local_image?: string | null; shop_image_webp?: string | null} | undefined>> = catalog;

export default function ItemEffectTooltip({trigger, effects, name, slot, image, context}: {
  trigger: ReactElement;
  effects: ItemEffects;
  name: string;
  slot: string;
  image?: string | null;
  context: string;
}) {
  return <BuildTooltip trigger={trigger} width={340} className="item-effect-tooltip" category={slot} fitViewport>
    <div className="item-effect-heading">
      {image && <img className="item-effect-art" src={image} alt=""/>}
      <div>
        <strong>{name}</strong>
        {effects.cost != null && <div className="item-effect-cost">{souls.format(effects.cost)} souls</div>}
      </div>
      {effects.tier != null && <span className="item-effect-tier">Tier {effects.tier}</span>}
    </div>
    {effects.sections.map(({kind, text, stats}, index) => <div className="item-effect-section" data-effect-kind={kind} key={index}>
      <div className="item-effect-label">{sectionNames[kind] ?? 'Effect'}</div>
      {text && <p>{text}</p>}
      {stats?.some(stat => !stat.featured) && <dl className="item-effect-stats">
        {stats.filter(stat => !stat.featured).map(({label, value}) => <div key={`${label}: ${value}`}>
          <dt>{label}</dt><dd>{value}</dd>
        </div>)}
      </dl>}
      {stats?.some(stat => stat.featured) && <dl className="item-effect-featured">
        {stats.filter(stat => stat.featured).map(({label, value}) => <div key={`${label}: ${value}`}>
          <dt>{label}</dt><dd>{value}</dd>
        </div>)}
      </dl>}
    </div>)}
    {!effects.sections.length && <p className="item-effect-unavailable">Effect details unavailable.</p>}
    {effects.upgradesTo?.length ? <div className="item-effect-section item-effect-upgrades">
      <div className="item-effect-label">Upgrades to</div>
      <ul>
        {effects.upgradesTo.map(id => {
          const upgrade = items[id];
          if (!upgrade) return null;
          const art = upgrade.local_image ?? upgrade.shop_image_webp;
          return <li key={id}>{art && <img src={art} alt=""/>}{upgrade.name}</li>;
        })}
      </ul>
    </div> : null}
    <div className="item-effect-context">{context}</div>
  </BuildTooltip>;
}
