import type {CSSProperties} from 'react';
import type {tooltipScaling} from '@/lib/tooltip-scaling.mjs';

export type TooltipStat = {
  label: string;
  value: string;
  scaling?: Omit<NonNullable<ReturnType<typeof tooltipScaling>>, 'kind'> & {kind: string};
  spirit?: number;
  /** Game property icon (e.g. fire rate, ammo, healing), tinted by `iconTone` when set. */
  icon?: string;
  iconTone?: string;
};

const coefficient = new Intl.NumberFormat('en-US', {maximumSignificantDigits: 4});

export default function TooltipStatValue({value, scaling, spirit, icon, iconTone, boonPortrait, mutedAffixes}: Omit<TooltipStat, 'label'> & {
  boonPortrait?: string; mutedAffixes?: boolean;
}) {
  const scale = scaling ?? (spirit ? {kind: 'spirit' as const, amount: spirit, unit: ''} : undefined);
  const parts = mutedAffixes ? /^([+−×-]?)(\d+(?:[.,]\d+)*)(\s*[%°a-z][%°. a-z/]*)?$/i.exec(value) : null;
  const amountText = <>
    {icon && <span className="tooltip-stat-icon" data-tone={iconTone} aria-hidden="true"
      style={{'--stat-icon': `url("${icon}")`} as CSSProperties}/>}
    {parts ? <>
      {parts[1] && <span className="tooltip-value-affix">{parts[1]}</span>}{parts[2]}
      {parts[3] && <span className="tooltip-value-affix">{parts[3]}</span>}
    </> : value}
  </>;
  if (scale?.kind !== 'boon' && scale?.kind !== 'spirit') return <>{amountText}</>;

  const amount = coefficient.format(scale.amount);
  const summary = `${amount}${scale.unit ?? ''} per ${scale.kind === 'boon' ? 'boon' : 'Spirit'}`;
  return <span className="tooltip-stat-value">
    <span>{amountText}</span>
    <small className="tooltip-stat-scaling" data-scale={scale.kind} title={summary}>
      <span className="tooltip-stat-icons" aria-hidden="true">
        <img src={`/game/tooltips/${scale.kind}-arrow.webp`} alt=""/>
        {scale.kind === 'boon' && boonPortrait && <img className="tooltip-boon-portrait" src={boonPortrait} alt=""/>}
      </span>
      <span aria-hidden="true">×{amount}</span>
      <span className="sr-only">{summary}</span>
    </small>
  </span>;
}
