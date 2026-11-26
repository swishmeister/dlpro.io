import snapshot from '@/lib/data/ranked.json';

const patchesWithMatches = new Set(snapshot.matches.map(match => match.patch));
const latest = snapshot.patches.find(patch => patch.id !== 'unknown');
const patches = snapshot.patches.filter(patch => patch === latest || patchesWithMatches.has(patch.id));

export function GET() {
  return Response.json({...snapshot, patches}, {headers: {'Cache-Control': 'private, max-age=300'}});
}
