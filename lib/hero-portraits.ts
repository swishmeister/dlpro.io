import minimapIconIds from './data/hero-minimap-icons.json';
import outcomePortraitIds from './data/hero-outcome-portraits.json';

const heroesWithMinimapIcons = new Set(minimapIconIds);
const heroesWithOutcomePortraits = new Set(outcomePortraitIds);

export function heroMinimapIcon(heroId: number | undefined, fallback: string) {
  return heroId !== undefined && heroesWithMinimapIcons.has(heroId) ? `/heroes/minimap/${heroId}.webp` : fallback;
}

export function heroPortrait(heroId: number | undefined, image: string, won: boolean | null) {
  const id = heroId ?? Number(/^\/heroes\/(\d+)\.webp$/.exec(image)?.[1]);
  if (won === null || !heroesWithOutcomePortraits.has(id)) return image;
  return `/heroes/outcomes/${id}-${won ? 'win' : 'loss'}.webp`;
}
