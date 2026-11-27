/**
 * @param {{class_name?: string, specific_stat_scale_type?: string, stat_scale?: number} | undefined} scale
 * @param {string} [unit]
 * @returns {{kind: 'boon' | 'spirit', amount: number, unit?: string} | undefined}
 */
export function tooltipScaling(scale, unit = '') {
  const {class_name: type, specific_stat_scale_type: stat, stat_scale: amount} = scale ?? {};
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount === 0) return;

  const isBoon = stat === 'ELevelUpBoons' || (!stat && type === 'scale_function_healing_boon_scale');
  const isSpirit = stat === 'ETechPower' || (!stat &&
    (type === 'scale_function_tech_damage' || type === 'scale_function_healing_spirit_scale'));
  if (!isBoon && !isSpirit) return;

  return {kind: isBoon ? 'boon' : 'spirit', amount, ...(unit ? {unit} : {})};
}
