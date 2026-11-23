'use client';

import type {ReactElement} from 'react';
import details from '@/lib/data/ability-effects.json';
import BuildTooltip from './BuildTooltip';

type AbilityStat = {label: string; value: string; spirit?: number};
type AbilityDetails = {
  header: AbilityStat[];
  sections: {text?: string; groups?: {label?: string; stats: AbilityStat[]}[]; stats?: AbilityStat[]}[];
  upgrades: {text?: string; stats?: AbilityStat[]}[];
};

export const detailsByAbility: Readonly<Record<number, AbilityDetails | undefined>> = details;
const tierCosts = [1, 2, 5];
const scale = new Intl.NumberFormat('en-US', {maximumFractionDigits: 3});

function AbilityStats({stats, className}: {stats: AbilityStat[]; className: string}) {
  return <dl className={className}>{stats.map(({label, value, spirit}) => <div key={`${label}: ${value}`}>
    <dt>{label}</dt>
    <dd>{value}{spirit !== undefined && <small title="Spirit scaling">×{scale.format(spirit)} Spirit</small>}</dd>
  </div>)}</dl>;
}

export default function AbilityEffectTooltip({trigger, effects, name, image, context, selectedTier}: {
  trigger: ReactElement;
  effects: AbilityDetails;
  name: string;
  image: string;
  context?: string;
  selectedTier?: number | null;
}) {
  return <BuildTooltip trigger={trigger} width={410} className="ability-effect-tooltip">
    <div className="ability-effect-heading">
      {image && <img src={image} alt=""/>}
      <strong>{name}</strong>
    </div>
    {effects.header.length > 0 && <AbilityStats className="ability-effect-header-stats" stats={effects.header}/>}
    {effects.sections.map(({text, groups, stats}, index) => <div className="ability-effect-section" key={index}>
      {text && <p>{text}</p>}
      {groups?.map(({label, stats: featured}, groupIndex) => <div className="ability-effect-group" key={groupIndex}>
        {label && <div className="ability-effect-group-label">{label}</div>}
        <AbilityStats className="ability-effect-featured" stats={featured}/>
      </div>)}
      {stats && <AbilityStats className="ability-effect-extra" stats={stats}/>}
    </div>)}
    {effects.upgrades.some(tier => tier.text || tier.stats?.length) &&
      <div className="ability-effect-upgrades" aria-label="Ability upgrades">
        {effects.upgrades.map(({text, stats}, index) => <div className="ability-effect-tier" key={index} data-current={selectedTier === index + 1}>
          <div className="ability-effect-tier-label">
            <img src="/game/Ability_point_unlock_icon.png" alt=""/>
            {tierCosts[index]} AP
          </div>
          {text ? <p>{text}</p> : stats ? <AbilityStats className="ability-effect-tier-stats" stats={stats}/> : null}
        </div>)}
      </div>}
    {context && <div className="item-effect-context">{context}</div>}
  </BuildTooltip>;
}
