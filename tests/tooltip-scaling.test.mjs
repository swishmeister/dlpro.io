import assert from 'node:assert/strict';
import test from 'node:test';
import {tooltipScaling} from '../lib/tooltip-scaling.mjs';

test('tooltip scaling preserves boon coefficients and units', () => {
  assert.deepEqual(tooltipScaling({
    specific_stat_scale_type: 'ELevelUpBoons', stat_scale: 0.2,
  }, 'm'), {kind: 'boon', amount: 0.2, unit: 'm'});
  assert.deepEqual(tooltipScaling({
    class_name: 'scale_function_healing_boon_scale', stat_scale: 3,
  }), {kind: 'boon', amount: 3});
});

test('Spirit scaling handles explicit and default scale functions with signed coefficients', () => {
  assert.deepEqual(tooltipScaling({
    specific_stat_scale_type: 'ETechPower', stat_scale: -0.01,
  }, 's'), {kind: 'spirit', amount: -0.01, unit: 's'});
  assert.deepEqual(tooltipScaling({
    class_name: 'scale_function_tech_damage', stat_scale: 0.525,
  }), {kind: 'spirit', amount: 0.525});
  assert.equal(tooltipScaling({specific_stat_scale_type: 'ETechPower', stat_scale: 0}), undefined);
  assert.equal(tooltipScaling({class_name: 'scale_function_tech_damage', specific_stat_scale_type: 'EWeaponDamageScale', stat_scale: 0.7}), undefined);
});
