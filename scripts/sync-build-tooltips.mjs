import {access, mkdir, readFile, writeFile} from 'node:fs/promises';
import {itemTooltipText} from '../lib/item-tooltip-text.mjs';
import {tooltipScaling} from '../lib/tooltip-scaling.mjs';

const assetUrl = 'https://api.deadlock-api.com/v1/assets/items?language=english';
const localSnapshot = process.argv[2];
const assets = JSON.parse(localSnapshot
  ? await readFile(localSnapshot, 'utf8')
  : await fetch(assetUrl, {signal: AbortSignal.timeout(30000)}).then(response => {
    if (!response.ok) throw new Error(`Deadlock assets returned HTTP ${response.status}`);
    return response.text();
  }));
const catalog = JSON.parse(await readFile(new URL('../lib/data/catalog.json', import.meta.url), 'utf8'));

function plainText(value = '') {
  return value.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function formatStat(property) {
  const label = plainText(property?.label ?? property?.postvalue_label);
  const value = String(property?.value ?? '').trim();
  if (!label || !value || value === String(property.disable_value)) return null;

  const unit = property.postfix ?? '';
  const prefix = property.prefix === '{s:sign}'
    ? (/^\d/.test(value) && parseFloat(value) > 0 ? '+' : '')
    : property.prefix ?? '';
  const scaling = tooltipScaling(property.scale_function, unit.trim());
  return {label, value: `${/^[+-]/.test(value) ? '' : prefix}${value}${value.endsWith(unit.trim()) ? '' : unit}`,
    ...(scaling ? {scaling} : {})};
}

// Tints from the game's ability_property_icons.vcss (`wash-color` per `.prop_<css_class>`).
// Classes not listed keep the icon's own colours (white, or multi-colour `_color` art).
const iconTones = {
  fire_rate: 'weapon', clipsize: 'weapon', reload_speed: 'weapon', melee_damage: 'weapon', courage: 'weapon',
  health: 'vitality', healing: 'vitality', combat_barrier: 'vitality', move_speed: 'vitality', stamina_recovery: 'vitality',
  tech_power: 'spirit', slow: 'spirit', spirit: 'spirit', silence: 'spirit',
  fortitude: 'fortitude', souls: 'souls', damage: 'enemy', curse: 'enemy',
};
const hiddenIconClasses = new Set(['generic']);
const iconDirectory = new URL('../public/game/property-icons/', import.meta.url);
const iconSources = new Map();

function statIcon(property) {
  if (!property?.icon || hiddenIconClasses.has(property.css_class)) return {};
  const file = property.icon.split('/').pop();
  const known = iconSources.get(file);
  if (known && known !== property.icon) throw new Error(`Two property icons share the file name ${file}`);
  iconSources.set(file, property.icon);
  const tone = iconTones[property.css_class];
  return {icon: `/game/property-icons/${file}`, ...(tone ? {iconTone: tone} : {})};
}

async function saveIcons() {
  await mkdir(iconDirectory, {recursive: true});
  let downloaded = 0;
  for (const [file, url] of iconSources) {
    const target = new URL(file, iconDirectory);
    if (await access(target).then(() => true, () => false)) continue;
    const response = await fetch(url, {signal: AbortSignal.timeout(30000)});
    if (!response.ok) throw new Error(`Property icon ${url} returned HTTP ${response.status}`);
    await writeFile(target, Buffer.from(await response.arrayBuffer()));
    downloaded++;
  }
  return downloaded;
}

function effectSections(item) {
  const defaultKind = item.is_active_item ? 'active' : 'passive';
  const sections = (item.tooltip_sections ?? []).flatMap(section => (section.section_attributes ?? []).flatMap(attribute => {
    const kind = section.section_type ?? defaultKind;
    const descriptions = itemTooltipText(attribute.loc_string);
    const featured = [...(attribute.important_properties ?? []), ...(attribute.important_properties_with_icon ?? [])];
    const keys = new Set([...(attribute.elevated_properties ?? []), ...(attribute.properties ?? []), ...featured]);
    const stats = [...keys].flatMap(key => {
      const property = item.properties?.[key];
      const stat = formatStat(property);
      if (!stat) return [];
      if (!featured.includes(key)) return [stat];
      const tone = {healing: 'vitality', tech_damage: 'spirit'}[property.css_class];
      return [{...stat, featured: true, ...(tone ? {tone} : {}), ...statIcon(property)}];
    });
    return descriptions || stats.length ? [{kind, ...(descriptions ? {text: descriptions} : {}), ...(stats.length ? {stats} : {})}] : [];
  }));

  if (sections.some(section => section.text)) return sections;
  const description = itemTooltipText(item.description?.[defaultKind] ?? item.description?.desc);
  if (description) sections.push({kind: defaultKind, text: description});
  return sections;
}

function abilityDetails(ability) {
  const {properties = {}, tooltip_details: tooltip = {}, description = {}} = ability;
  const stat = key => {
    const formatted = formatStat(properties[key]);
    return formatted ? [formatted] : [];
  };
  // The game shows property icons on header and important stats, not on the basic list.
  const iconStat = key => stat(key).map(formatted => ({...formatted, ...statIcon(properties[key])}));
  const range = Number.parseFloat(properties.AbilityCastRange?.value) > 0 ? 'AbilityCastRange' : 'Radius';
  const header = [...new Set(['AbilityCooldown', range, 'AbilityDuration', ...(tooltip.additional_header_properties ?? [])])]
    .filter(key => Number.parseFloat(properties[key]?.value) !== 0)
    .flatMap(iconStat);
  const sections = (tooltip.info_sections ?? []).flatMap(section => {
    const text = itemTooltipText(section.loc_string); // keeps highlight runs, like item descriptions
    const groups = (section.properties_block ?? []).flatMap(block => {
      const label = plainText(block.loc_string).replace(/:$/, '');
      const keys = new Set((block.properties ?? []).flatMap(entry => [entry.important_property, entry.show_property_value].filter(Boolean)));
      const stats = [...keys].flatMap(iconStat);
      return stats.length ? [{...(label ? {label} : {}), stats}] : [];
    });
    const stats = (section.basic_properties ?? []).flatMap(stat);
    return text || groups.length || stats.length
      ? [{...(text ? {text} : {}), ...(groups.length ? {groups} : {}), ...(stats.length ? {stats} : {})}]
      : [];
  });
  const fallbackText = plainText(description.desc ?? description.passive ?? description.quip);
  if (fallbackText && !sections.some(section => section.text)) sections.unshift({text: fallbackText});

  const upgrades = (ability.upgrades ?? []).map((tier, index) => {
    const text = plainText(description[`t${index + 1}_desc`]);
    const stats = (tier.property_upgrades ?? []).flatMap(change => {
      if (change.bonus === undefined || change.bonus === null) return [];
      const property = properties[change.name];
      const label = property?.label ?? property?.postvalue_label ?? change.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
      if (change.upgrade_type === 'EAddToScale' || change.upgrade_type === 'EMultiplyScale') {
        const type = {ETechPower: 'Spirit', ELevelUpBoons: 'Boon'}[change.scale_stat_filter] ?? 'Stat';
        return [{label: `${label} · ${type} scaling`, value: change.upgrade_type === 'EMultiplyScale'
          ? `×${change.bonus}` : `${Number(change.bonus) > 0 ? '+' : ''}${change.bonus}`}];
      }
      if (text) return [];
      if (change.upgrade_type === 'EMultiplyBase') return [{label, value: `×${change.bonus}`}];
      const formatted = formatStat({label, value: change.bonus, postfix: property?.postfix, prefix: '{s:sign}'});
      return formatted ? [formatted] : [];
    });
    return {...(text ? {text} : {}), ...(stats.length ? {stats} : {})};
  });

  return {header, sections, upgrades};
}

const upgrades = assets.filter(item => item.type === 'upgrade' && catalog.items[item.id]);
const upgradesByComponent = new Map();
for (const item of upgrades.filter(item => item.shopable && !item.disabled)) {
  for (const component of item.component_items ?? []) {
    if (!upgradesByComponent.has(component)) upgradesByComponent.set(component, []);
    upgradesByComponent.get(component).push(item.id);
  }
}
const effects = Object.fromEntries(upgrades
  .map(item => [item.id, {
    ...(item.item_tier ? {tier: item.item_tier} : {}),
    ...(item.cost ? {cost: item.cost} : {}),
    ...(upgradesByComponent.has(item.class_name) ? {upgradesTo: upgradesByComponent.get(item.class_name)} : {}),
    sections: effectSections(item),
  }]));
const abilityIds = new Set(Object.values(catalog.heroes).flatMap(hero => hero.abilities));
const abilities = Object.fromEntries(assets.filter(asset => asset.type === 'ability' && abilityIds.has(asset.id))
  .map(ability => [ability.id, abilityDetails(ability)]));

if (!Object.values(effects).some(item => item.sections.length) || !Object.keys(abilities).length) {
  throw new Error('Item or ability details were unavailable');
}
const downloadedIcons = await saveIcons();
await writeFile(new URL('../lib/data/item-effects.json', import.meta.url), JSON.stringify(effects) + '\n');
await writeFile(new URL('../lib/data/ability-effects.json', import.meta.url), JSON.stringify(abilities) + '\n');
console.log(`Saved details for ${Object.keys(effects).length} items and ${Object.keys(abilities).length} abilities`
  + ` (${iconSources.size} property icons, ${downloadedIcons} downloaded)`);
