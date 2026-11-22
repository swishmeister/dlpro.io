const CONSUMED_BY_UPGRADE = 1;

export function wasSold(item) {
  return item.soldTime > 0 && item.flags === 0;
}

function dependsOn(itemId, componentId, componentIds, seen = new Set()) {
  if (seen.has(itemId)) return false;
  seen.add(itemId);
  const parts = componentIds[itemId] ?? [];
  return parts.includes(componentId) ||
    parts.some(part => dependsOn(part, componentId, componentIds, seen));
}

export function buildItemTimeline(items, componentIds) {
  const moments = new Map();
  const entriesAt = time => {
    if (!moments.has(time)) moments.set(time, []);
    return moments.get(time);
  };

  for (const item of items) {
    entriesAt(item.time).push({ item, action: 'purchase', components: [] });
  }

  for (const item of items) {
    if (!(item.soldTime > 0)) continue;
    const simultaneous = entriesAt(item.soldTime);
    if (wasSold(item)) {
      simultaneous.push({ item, action: 'sale', components: [] });
      continue;
    }

    // The game records component consumption in soldTime and sets the low flag bit.
    // Older imports may lack flags, so only link them when the recipe and time agree.
    if (item.flags != null && !(item.flags & CONSUMED_BY_UPGRADE)) continue;
    const upgrade = simultaneous.find(entry =>
      entry.action !== 'sale' &&
      entry.item.index !== item.index &&
      dependsOn(entry.item.id, item.id, componentIds)
    );
    if (upgrade) {
      upgrade.action = 'upgrade';
      upgrade.components.push(item);
    }
  }

  return Array.from(moments, ([time, entries]) => ({ time, entries }))
    .filter(moment => moment.entries.length > 0)
    .sort((a, b) => a.time - b.time);
}
