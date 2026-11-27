// Win-rate colour scale: just under 50% is yellow, lower is orange, lowest is red;
// above 50% turns greener the higher it goes. Hue anchors are linearly interpolated.
const anchors: [rate: number, hue: number, saturation: number][] = [
  [0.40, 2, 82],   // red
  [0.45, 26, 88],  // orange
  [0.485, 50, 88], // yellow
  [0.50, 62, 60],  // neutral yellow-green at even
  [0.53, 100, 55],
  [0.58, 135, 62], // strong green
];

export function winRateColor(rate: number | null | undefined) {
  if (rate == null || !Number.isFinite(rate)) return undefined;
  const r = Math.min(Math.max(rate, anchors[0][0]), anchors[anchors.length - 1][0]);
  const upper = anchors.findIndex(([at]) => at >= r);
  const [a, b] = upper <= 0 ? [anchors[0], anchors[0]] : [anchors[upper - 1], anchors[upper]];
  const t = b[0] === a[0] ? 0 : (r - a[0]) / (b[0] - a[0]);
  const hue = a[1] + (b[1] - a[1]) * t;
  const saturation = a[2] + (b[2] - a[2]) * t;
  return `hsl(${hue.toFixed(0)} ${saturation.toFixed(0)}% 64%)`;
}
