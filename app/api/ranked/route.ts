import snapshot from '@/lib/data/ranked.json';

export function GET() {
  return Response.json(snapshot, {headers: {'Cache-Control': 'private, max-age=300'}});
}
