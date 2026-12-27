import type { UnshotAnswer } from '@/lib/photos';
import { getDb } from '@/server/db';
import { json, route } from '@/server/http';
import { ask } from '@/server/photos';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const answer: UnshotAnswer = await ask(await getDb(), async (p) => ({ state: 'ok' as const, ids: await p.unshot() }));
  return json(answer);
});
