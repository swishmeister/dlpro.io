const slugify = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Brackets spell the same team several ways ("Mischief", "mischief"). Pick one spelling per team: the most
 * common, then the one with more capitals, so "Headcrabs" wins a tie with "headcrabs".
 * @param {string[]} names every listed team name, one entry per appearance
 * @returns {Record<string, string>} lower-case name to spelling, for names seen in more than one spelling
 */
export function teamSpellings(names) {
  const counts = new Map();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const spellings = counts.get(key) ?? new Map();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    counts.set(key, spellings);
  }
  const capitals = name => name.replace(/[^A-Z]/g, '').length;
  return Object.fromEntries([...counts].filter(([, spellings]) => spellings.size > 1).map(([key, spellings]) => [key,
    [...spellings].sort(([a, countA], [b, countB]) => countB - countA || capitals(b) - capitals(a) || a.localeCompare(b))[0][0],
  ]).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * @template {{name: string, slug: string, aliases?: string[]}} Team
 * @param {Team[]} directory
 * @param {Record<string, string>} [spellings] from teamSpellings, for teams outside the directory
 */
export function createTeamIdentity(directory, spellings = {}) {
  const brands = new Map();
  for (const team of directory) {
    for (const name of [team.slug, team.name, ...(team.aliases ?? [])]) {
      brands.set(name.trim().toLowerCase(), team);
      brands.set(slugify(name), team);
    }
  }
  const brand = name => brands.get(name.trim().toLowerCase()) ?? brands.get(slugify(name));
  return {
    brand,
    name: name => brand(name)?.name ?? spellings[name.trim().toLowerCase()] ?? name,
    slug: name => brand(name)?.slug ?? slugify(name),
  };
}
