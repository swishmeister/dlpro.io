'use client';

import type {CSSProperties} from 'react';
import {usePathname} from 'next/navigation';

/** One in-game city scene per section, shown behind frosted glass (see .site-backdrop in player-profiles.css). */
const scenes: [prefix: string, scene: string][] = [
  ['/pro', 'sanguine-street'],
  ['/teams', 'baroness-hotel'],
  ['/players', 'atlas-statue'],
  ['/heroes', 'salt-chalk'],
  ['/ranked', 'eclipse-danas'],
];

export default function SiteBackdrop() {
  const pathname = usePathname() ?? '/';
  const scene = scenes.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? 'eclipse-danas';
  // Layers, bottom to top: frosted base (::before), sharper side copy, light bloom, tint + black centre (::after).
  return <div className="site-backdrop" data-scene={scene} aria-hidden="true"
    style={{'--scene': `url('/backgrounds/${scene}.webp')`} as CSSProperties}>
    <span className="site-backdrop-sides"/>
    <span className="site-backdrop-bloom"/>
  </div>;
}
