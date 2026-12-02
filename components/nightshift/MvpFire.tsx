'use client';

import {useEffect, useRef, type CSSProperties} from 'react';

/* MVP match cards: the in-game stylized kill-streak fire raging behind the hero portrait
   (public/game/mvp/stylized-flame-strip.webp: the 16 frames of the game's
   particles/ui/ui_topbar_killstreak_stylized_fire texture, coloured to its teal and motion-
   interpolated with ffmpeg's minterpolate to 36 frames, stacked in one strip). */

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
/* Each flame gets its own loop time from this list (shuffled per card): 36 frames in about 1.5s
   is about 24fps. The small spread keeps overlapping flames slowly drifting in and out of step. */
const FLICKER_SECONDS = [1.35, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65];
const SURGE_SECONDS: [number, number] = [2.1, 3.2];
const WHIP_SECONDS: [number, number] = [2.7, 3.4];
/* How much faster the fire runs while the card is hovered or focused. */
const HOVER_RATE = 1.25;

const seconds = (value: number) => `${value.toFixed(3)}s`;

export function MvpPortraitFire({seed}: {seed: string}) {
  const ref = useRef<HTMLSpanElement>(null);

  /* Speed the fire up on hover by raising every animation's playback rate. Unlike changing the CSS
     durations, this keeps each flame at its current point, so the change is smooth. */
  useEffect(() => {
    const fire = ref.current;
    const card = fire?.closest('.match-card, .series-mvp');
    if (!fire || !card || typeof fire.getAnimations !== 'function') return;
    const setRate = (rate: number) => {
      for (const animation of fire.getAnimations({subtree: true})) animation.updatePlaybackRate(rate);
    };
    const speedUp = () => setRate(HOVER_RATE);
    const slowDown = () => { if (!card.matches(':hover, :focus-within')) setRate(1); };
    card.addEventListener('pointerenter', speedUp);
    card.addEventListener('pointerleave', slowDown);
    card.addEventListener('focusin', speedUp);
    card.addEventListener('focusout', slowDown);
    return () => {
      card.removeEventListener('pointerenter', speedUp);
      card.removeEventListener('pointerleave', slowDown);
      card.removeEventListener('focusin', speedUp);
      card.removeEventListener('focusout', slowDown);
    };
  }, []);

  /* Pause the fire while it is off screen. Each flame frame repaints the page around it, and a page
     of MVP cards kept every fire burning, on screen or not, which made scrolling heavier. The margin
     restarts a fire just before it scrolls into view. */
  useEffect(() => {
    const fire = ref.current;
    if (!fire || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => fire.toggleAttribute('data-paused', !entry.isIntersecting),
      {rootMargin: '200px 0px'});
    observer.observe(fire);
    return () => observer.disconnect();
  }, []);

  const rand = random(`portrait:${seed}`);
  const between = ([min, max]: [number, number]) => min + rand() * (max - min);
  // Shuffle the flicker speeds, and start each flame at an evenly spaced point in the frame loop
  // (golden-ratio steps from a seeded start), so no two flames show nearby frames at once.
  const speeds = [...FLICKER_SECONDS].sort(() => rand() - .5);
  const phaseStart = rand();
  const flames = FIREBALL.map(({left, height, bottom, lean, tip}, index) => {
    const flicker = speeds[index % speeds.length];
    const motion = between(tip ? WHIP_SECONDS : SURGE_SECONDS);
    const flickerDelay = -((phaseStart + index * .618034) % 1) * flicker;
    return {
      tip,
      style: {
        left, height, bottom,
        '--flame-lean': `${(lean + (rand() * 2 - 1) * 4).toFixed(1)}deg`,
        // Mirror flames on the right so every flame curls in toward the center.
        '--flame-flip': lean < 0 ? -1 : 1,
        animationDuration: `${seconds(flicker)}, ${seconds(motion)}`,
        animationDelay: `${seconds(flickerDelay)}, ${seconds(-rand() * motion)}`,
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
      animationDuration: seconds(duration),
      animationDelay: seconds(-rand() * duration),
    } as CSSProperties;
  });
  return <span ref={ref} className="mvp-portrait-fire" aria-hidden="true">
    {flames.map(({tip, style}, i) => <i key={i} className="mvp-flame" data-tip={tip || undefined} style={style}/>)}
    {sparks.map((style, i) => <b key={i} className="mvp-spark" style={style}/>)}
  </span>;
}
