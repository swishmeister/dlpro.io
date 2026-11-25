const slugify = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * @template {{name: string, slug: string, aliases?: string[]}} Team
 * @param {Team[]} directory
 */
export function createTeamIdentity(directory) {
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
    name: name => brand(name)?.name ?? name,
    slug: name => brand(name)?.slug ?? slugify(name),
  };
}
