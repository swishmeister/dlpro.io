import {searchIndex} from '@/lib/site-search';

export function GET() {
  return Response.json(searchIndex(), {headers: {'Cache-Control': 'public, max-age=300'}});
}
