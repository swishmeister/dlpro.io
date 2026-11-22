const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-US');

export function matchesName(name: string, query: string) {
  const normalizedName = normalize(name);
  return normalize(query).trim().split(/\s+/).every(word => normalizedName.includes(word));
}
