import {buildItemTimeline, wasSold} from '@/lib/item-timeline.mjs';
import componentIds from '@/lib/data/item-components.json';
import {items as itemCatalog} from '@/lib/data/catalog.json';
import {ChevronRight} from 'lucide-react';
import ItemEffectTooltip, {effectsByItem} from './ItemEffectTooltip';

export type ShopItem = {
  id: number;
  index: number;
  name: string;
  image?: string;
  slot: string;
  time: number;
  soldTime?: number | null;
  flags?: number;
};

type TimelineEntry = {item: ShopItem; action: string; components: ShopItem[]};
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const catalog: Record<string, {cost?: number | null; shop_image?: string | null; shop_image_webp?: string | null; local_image?: string | null}> = itemCatalog;
const tiers: Record<number, string> = {800: 'I', 1600: 'II', 3200: 'III', 6400: 'IV'};

export function ItemTile({item, compact = false, iconOnly = false, title, showEffects = false}: {
  item: ShopItem;
  compact?: boolean;
  iconOnly?: boolean;
  title?: string;
  showEffects?: boolean;
}) {
  const sold = wasSold(item) ? ` · Sold at ${clock(item.soldTime!)}` : '';
  const definition = catalog[item.id];
  const image = definition?.local_image || definition?.shop_image_webp || definition?.shop_image || item.image;
  const tier = definition?.cost ? tiers[definition.cost] : undefined;
  const effects = showEffects ? effectsByItem[item.id] : undefined;
  const context = title ?? `Bought at ${clock(item.time)}${sold}`;
  const tile = <span className={`shop-tile ${item.slot} ${iconOnly ? 'icon-only' : compact ? 'compact' : ''}`}
    title={effects ? undefined : title ?? `${item.name} · ${context}`}
    tabIndex={effects && !iconOnly ? 0 : undefined}>
    <span className="shop-art">
      {image && <img src={image} alt="" loading="lazy"/>}
      {tier && <span className="shop-tier" aria-hidden="true">{tier}</span>}
    </span>
    <span className={iconOnly ? 'sr-only' : 'shop-name'}>{item.name}</span>
  </span>;
  return effects
    ? <ItemEffectTooltip trigger={tile} effects={effects} name={item.name} slot={item.slot} image={image} context={context}/>
    : tile;
}

export default function ItemTimeline({items, at, onSelect}: {
  items: ShopItem[];
  at: number;
  onSelect: (time: number) => void;
}) {
  const moments = buildItemTimeline(items, componentIds);
  return <section className="purchase-section">
    <div className="section-heading">
      <h3>Item purchase timeline</h3>
      <p className="muted">Select a time to inspect the inventory. Red marks sales.</p>
    </div>
    {moments.length === 0 ? <p className="muted">No item purchases recorded.</p> :
      <ol className="item-timeline">
        {moments.map(({time, entries}: {time: number; entries: TimelineEntry[]}) => {
          const itemEvents = entries.map(({item, action, components}) => ({
            item, action, label: action === 'sale'
              ? `Sold ${item.name}`
              : action === 'upgrade'
                ? `Upgraded to ${item.name} from ${components.map(part => part.name).join(' + ')}`
                : `Bought ${item.name}`,
          }));
          return <li key={time}>
            <button
              className="timeline-moment"
              type="button"
              aria-label={`Inspect inventory at ${clock(time)}. ${itemEvents.map(({label}) => label).join('. ')}`}
              aria-pressed={time === at}
              onClick={() => onSelect(time)}
            >
              <span className="timeline-items">
                {itemEvents.map(({item, action, label}) =>
                  <span className={`timeline-item ${action}`} key={`${action}-${item.index}`}>
                    <ItemTile item={item} iconOnly showEffects title={`${label} at ${clock(time)}`}/>
                  </span>)}
              </span>
              <span className="timeline-time">{clock(time)}</span>
            </button>
            <ChevronRight className="timeline-arrow" size={12} aria-hidden="true"/>
          </li>;
        })}
      </ol>
    }
  </section>;
}
