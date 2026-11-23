import minimapIconIds from './data/hero-minimap-icons.json';
import outcomePortraitIds from './data/hero-outcome-portraits.json';
import portraitScales from './data/hero-portrait-scales.json';

const heroesWithMinimapIcons = new Set(minimapIconIds);
const heroesWithOutcomePortraits = new Set(outcomePortraitIds);
// Compensate for transparent padding based on the visible silhouette of each image.
const scalesByPortrait: Readonly<Record<string, number | undefined>> = portraitScales;

export function heroMinimapIcon(heroId: number | undefined, fallback: string) {
  return heroId !== undefined && heroesWithMinimapIcons.has(heroId) ? `/heroes/minimap/${heroId}.webp` : fallback;
}

export function heroPortrait(heroId: number | undefined, image: string, won: boolean | null) {
  const id = heroId ?? Number(/^\/heroes\/(\d+)\.webp$/.exec(image)?.[1]);
  const src = won !== null && heroesWithOutcomePortraits.has(id)
    ? `/heroes/outcomes/${id}-${won ? 'win' : 'loss'}.webp`
    : image;
  return {src, scale: scalesByPortrait[src] ?? 1};
}
