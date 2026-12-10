/* Row packing for the home page grid (lib/home-ranking.ts decides each box's options). Kept free of data
   imports so it can be tested on its own. */

export type SpanOption = {span: number; cost: number};
/** The cheapest layout of `boxes` (given most important first) in rows of `columns`: each box takes one of
    its span options, rows fill left to right, and a box placed ahead of higher-ranked ones costs outOfOrder
    for each, and empty columns at the end cost gap each. Searched exhaustively (boxes ≤ ~12). */
export function packRows<T extends {options: SpanOption[]}>(boxes: T[],
  {columns, outOfOrder, gap}: {columns: number; outOfOrder: number; gap: number}): (T & {span: number})[] {
  const all = (1 << boxes.length) - 1;
  const memo = new Map<number, {cost: number; box: number; span: number}>();
  // The cheapest way to place the boxes not in `placed`, with `left` columns free in the current row.
  const solve = (placed: number, left: number): number => {
    if (placed === all) return left === columns ? 0 : left * gap;
    const key = placed * (columns + 1) + left;
    const known = memo.get(key);
    if (known) return known.cost;
    let best = {cost: Infinity, box: -1, span: 0};
    let skipped = 0;
    boxes.forEach((box, index) => {
      // The top box always comes first.
      if (placed & (1 << index) || (placed === 0 && index > 0)) return;
      for (const {span, cost} of box.options) {
        if (span > left) continue;
        const total = cost + skipped * outOfOrder + solve(placed | (1 << index), left === span ? columns : left - span);
        if (total < best.cost) best = {cost: total, box: index, span};
      }
      skipped++;
    });
    // No box fits the rest of this row (CSS grid would leave it empty too): the gap costs, and a new row starts.
    if (best.box < 0 && left < columns) best = {cost: left * gap + solve(placed, columns), box: -1, span: left};
    memo.set(key, best);
    return best.cost;
  };
  solve(0, columns);
  const layout: (T & {span: number})[] = [];
  for (let placed = 0, left = columns; placed !== all;) {
    const {box, span} = memo.get(placed * (columns + 1) + left)!;
    if (box < 0) {
      left = columns;
      continue;
    }
    layout.push({...boxes[box], span});
    placed |= 1 << box;
    left = left === span ? columns : left - span;
  }
  return layout;
}
