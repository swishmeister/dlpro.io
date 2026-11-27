import type {CSSProperties} from 'react';

/* Match card extras: a seeded crop of the card's paint-stroke texture for every card, and for MVP
   cards the in-game stylized kill-streak fire raging behind the hero portrait
   (public/game/mvp/stylized-flame-strip.webp, 16 frames stacked in one strip). */

/* Seeded random source, so a card looks the same on every render. */
function random(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), h = h << 13 | h >>> 19;
  return () => {
    h = Math.imul(h ^ h >>> 16, 2246822507);
    h = Math.imul(h ^ h >>> 13, 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/* Seeded crop position of the card texture, so each card shows a different part of it and the
   same card always looks the same. Set as CSS variables on the card. */
export function paperPosition(seed: string): CSSProperties {
  const rand = random(`paper:${seed}`);
  return {'--paper-x': `${Math.round(rand() * 100)}%`, '--paper-y': `${Math.round(rand() * 100)}%`} as CSSProperties;
}

/* Behind the hero portrait: a fireball. Low, wide flames round out its base, side flames lean in
   toward the center, and one tall center flame whips from side to side as the fireball's peak.
   Every flame flickers and surges on its own rhythm, and sparks are thrown upward. */
type FireballFlame = {left: string; height: string; bottom: string; lean: number; tip?: boolean};
const FIREBALL: FireballFlame[] = [
  // Base: wide, low flames that give the fireball its rounded bottom.
  {left: '30%', height: '82%', bottom: '-18%', lean: 34},
  {left: '70%', height: '84%', bottom: '-18%', lean: -34},
  // Body: flames leaning in toward the center.
  {left: '20%', height: '92%', bottom: '-8%', lean: 26},
  {left: '80%', height: '94%', bottom: '-8%', lean: -26},
  {left: '37%', height: '112%', bottom: '-10%', lean: 13},
  {left: '63%', height: '114%', bottom: '-10%', lean: -13},
  // Peak: the tallest flame, whipping above the middle of the portrait.
  {left: '50%', height: '138%', bottom: '-12%', lean: 0, tip: true},
];
const FLICKER_SECONDS: [number, number] = [1.2, 1.6];
const SURGE_SECONDS: [number, number] = [2.1, 3.2];
const WHIP_SECONDS: [number, number] = [2.7, 3.4];
/* Every duration is multiplied by the CSS variable --fire-pace, so the card can speed the whole
   fire up (on hover) without re-rendering. */
const paced = (seconds: number) => `calc(${seconds.toFixed(2)}s * var(--fire-pace, 1))`;

export function MvpPortraitFire({seed}: {seed: string}) {
  const rand = random(`portrait:${seed}`);
  const between = ([min, max]: [number, number]) => min + rand() * (max - min);
  const flames = FIREBALL.map(({left, height, bottom, lean, tip}) => {
    const flicker = between(FLICKER_SECONDS);
    const motion = between(tip ? WHIP_SECONDS : SURGE_SECONDS);
    return {
      tip,
      style: {
        left, height, bottom,
        '--flame-lean': `${(lean + (rand() * 2 - 1) * 4).toFixed(1)}deg`,
        // Mirror flames on the right so every flame curls in toward the center.
        '--flame-flip': lean < 0 ? -1 : 1,
        animationDuration: `${paced(flicker)}, ${paced(motion)}`,
        animationDelay: `${paced(-rand() * flicker)}, ${paced(-rand() * motion)}`,
      } as CSSProperties,
    };
  });
  const sparks = Array.from({length: 9}, () => {
    const duration = 2.3 + rand() * 1.8;
    return {
      left: `${(12 + rand() * 76).toFixed(1)}%`,
      bottom: `${(20 + rand() * 40).toFixed(1)}%`,
      '--spark-drift': `${((rand() * 2 - 1) * 18).toFixed(1)}px`,
      '--spark-rise': `${(-40 - rand() * 45).toFixed(1)}px`,
      animationDuration: paced(duration),
      animationDelay: paced(-rand() * duration),
    } as CSSProperties;
  });
  return <span className="mvp-portrait-fire" aria-hidden="true">
    {flames.map(({tip, style}, i) => <i key={i} className="mvp-flame" data-tip={tip || undefined} style={style}/>)}
    {sparks.map((style, i) => <b key={i} className="mvp-spark" style={style}/>)}
  </span>;
}
