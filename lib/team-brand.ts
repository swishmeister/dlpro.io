import directory from './data/team-directory.json';

export const teamDirectory = directory;
const byName = new Map(directory.flatMap(team =>
  [team.name, ...(team.aliases ?? [])].map(name => [name.toLowerCase(), team] as const)));

export function teamBrand(name: string) {
  return byName.get(name.toLowerCase());
}

export function teamSlug(name: string) {
  return teamBrand(name)?.slug ?? name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
