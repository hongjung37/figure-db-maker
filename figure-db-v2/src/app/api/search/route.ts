import { providers } from '@/providers';
import { json, route } from '@/server/http';
export const dynamic = 'force-dynamic';
export const GET = route(async (req) => {
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 100);
  return json({ provider: providers.search.name, hits: q.trim() ? await providers.search.search(q, 8) : [] });
});
