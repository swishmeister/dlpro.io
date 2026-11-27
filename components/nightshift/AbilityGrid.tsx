import {useState} from 'react';
import type {BuildAbilityStep} from '@/lib/deadlock-build-code';
import AbilityEffectTooltip, {detailsByAbility} from './AbilityEffectTooltip';

export type Ability = {id: number; slot: number; name: string; image: string};
export type AbilityStep = BuildAbilityStep;

const unlockIcon = '/game/Ability_unlock_icon.png';
const upgradeIcon = '/game/Ability_point_unlock_icon.png';
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function AbilityIcon({image, name}: Ability) {
  const [failed, setFailed] = useState(false);
  return image && !failed
    ? <img src={image} alt="" loading="lazy" onError={() => setFailed(true)}/>
    : <span className="image-fallback" aria-hidden="true">{name.slice(0, 2)}</span>;
}

export default function AbilityGrid({abilities = [], steps = [], boonPortrait}: {
  abilities?: Ability[]; steps?: AbilityStep[]; boonPortrait?: string;
}) {
  if (!abilities.length || !steps.length) return <p className="empty-state">Ability upgrade events are unavailable.</p>;

  return <section className="ability-section">
    <div className="section-heading">
      <div>
        <span className="eyebrow">RECORDED SKILL ORDER</span>
        <h3>Ability upgrade path</h3>
      </div>
      <div className="boon-key"><img src={unlockIcon} alt=""/>Unlock<img src={upgradeIcon} alt=""/>Upgrade</div>
    </div>
    <div className="ability-scroll" tabIndex={0} role="region" aria-label="Ability upgrade timeline">
      <div className="ability-grid" style={{gridTemplateColumns: `180px repeat(${steps.length}, 44px)`}}>
        <div className="grid-label">ABILITY</div>
        {steps.map((step, index) => <div key={index} className="step-number" title={`Recorded event ${index + 1} at ${clock(step.time)}`}>{index + 1}</div>)}
        {abilities.map(ability => {
          const effects = detailsByAbility[ability.id];
          const name = <div className="ability-name" tabIndex={effects ? 0 : undefined}>
            <AbilityIcon key={ability.image} {...ability}/>
            <span><b>{ability.slot}</b>{ability.name}</span>
          </div>;
          return <div className="ability-grid-row" key={ability.id}>
            {effects ? <AbilityEffectTooltip trigger={name} effects={effects} name={ability.name}
              boonPortrait={boonPortrait}/> : name}
            {steps.map((step, index) => {
              if (step.id !== ability.id) return <div key={index} className="ability-cell"/>;
              const unlocked = step.tier === 0;
              const upgrade = unlocked ? 'Unlock' : step.tier === null ? 'Recorded upgrade' : `Tier ${step.tier}`;
              const context = `${upgrade} at ${clock(step.time)}`;
              const cell = <div key={index} className="ability-cell filled" title={effects ? undefined : `${ability.name} · ${context}`}>
                <img src={unlocked ? unlockIcon : upgradeIcon} alt={context}/>
                {!unlocked && <small aria-hidden="true">{step.tier ?? '?'}</small>}
              </div>;
              return effects
                ? <AbilityEffectTooltip key={index} trigger={cell} effects={effects} name={ability.name}
                  context={context} selectedTier={step.tier} boonPortrait={boonPortrait}/>
                : cell;
            })}
          </div>;
        })}
        <div className="grid-label time-label">MATCH TIME</div>
        {steps.map((step, index) => <div className="step-time" key={index}>{clock(step.time)}</div>)}
      </div>
    </div>
    <p className="muted">Columns show recorded unlocks and upgrades in order, with tier and match time.</p>
  </section>;
}
