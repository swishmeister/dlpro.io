'use client';

import type {ReactElement} from 'react';
import details from '@/lib/data/ability-effects.json';
import BuildTooltip from './BuildTooltip';
import TooltipStatValue, {type TooltipStat} from './TooltipStatValue';

type TooltipText = string | {text: string; tone?: string}[];
type AbilityDetails = {
  header: TooltipStat[];
  sections: {text?: TooltipText; groups?: {label?: string; stats: TooltipStat[]}[]; stats?: TooltipStat[]}[];
  upgrades: {text?: string; stats?: TooltipStat[]}[];
};

export const detailsByAbility: Readonly<Record<number, AbilityDetails | undefined>> = details;
const tierCosts = [1, 2, 5];

function Text({text}: {text: TooltipText}) {
  return typeof text === 'string' ? <>{text}</>
    : <>{text.map((run, index) => <span key={index} data-tone={run.tone}>{run.text}</span>)}</>;
}

/**
 * Layout follows the game's ability tooltip (citadel_ability_details_panel / _property_panel /
 * citadel_tooltip_ability_upgrade_button): name with header chips, description, "promoted" stat tiles,
 * a two-column list of basic stats, then the three upgrade tiers side by side.
 */
export default function AbilityEffectTooltip({trigger, effects, name, context, selectedTier, boonPortrait}: {
  trigger: ReactElement;
  effects: AbilityDetails;
  name: string;
  context?: string;
  selectedTier?: number | null;
  boonPortrait?: string;
}) {
  const hasUpgrades = effects.upgrades.some(tier => tier.text || tier.stats?.length);
  return <BuildTooltip trigger={trigger} width={410} className="ability-effect-tooltip">
    <header className="ability-tt-header">
      <strong className="ability-tt-name">{name}</strong>
      {effects.header.length > 0 && <dl className="ability-tt-chips">
        {effects.header.map(({label, ...stat}) => <div key={label} title={label}>
          <dt className="sr-only">{label}</dt>
          <dd><TooltipStatValue {...stat} boonPortrait={boonPortrait} mutedAffixes/></dd>
        </div>)}
      </dl>}
    </header>

    {effects.sections.map(({text, groups, stats}, index) => <section className="ability-tt-section" key={index}>
      {text && <p className="ability-tt-desc"><Text text={text}/></p>}
      {groups?.map(({label, stats: promoted}, groupIndex) => <div className="ability-tt-group" key={groupIndex}>
        {label && <h3 className="ability-tt-group-label">{label}</h3>}
        <dl className="ability-tt-promoted">
          {promoted.map(({label: statLabel, ...stat}) => <div key={`${statLabel}: ${stat.value}`}
            data-scaling={stat.scaling?.kind ?? (stat.spirit ? 'spirit' : undefined)}>
            <dd><TooltipStatValue {...stat} boonPortrait={boonPortrait} mutedAffixes/></dd>
            <dt>{statLabel}</dt>
          </div>)}
        </dl>
      </div>)}
      {stats && <dl className="ability-tt-basic">
        {stats.map(({label, ...stat}) => <div key={`${label}: ${stat.value}`}>
          <dd><TooltipStatValue {...stat} boonPortrait={boonPortrait} mutedAffixes/></dd>
          <dt>{label}</dt>
        </div>)}
      </dl>}
    </section>)}

    {hasUpgrades && <ol className="ability-tt-upgrades" aria-label="Ability upgrades">
      {effects.upgrades.map(({text, stats}, index) => <li key={index}
        data-owned={selectedTier != null && index + 1 <= selectedTier ? true : undefined}
        data-current={selectedTier === index + 1 ? true : undefined}>
        <div className="ability-tt-cost">
          <img src="/game/Ability_point_unlock_icon.png" alt=""/>
          <span>{tierCosts[index]}<span className="sr-only"> ability points</span></span>
        </div>
        <div className="ability-tt-upgrade-body">
          {text ? <p className="ability-tt-upgrade-text">{text}</p>
            : stats?.map(({label, value}) => <p className="ability-tt-upgrade-stat" key={`${label}: ${value}`}>
              <strong>{value}</strong><span>{label}</span>
            </p>)}
        </div>
      </li>)}
    </ol>}
    {context && <div className="effect-tooltip-context">{context}</div>}
  </BuildTooltip>;
}
