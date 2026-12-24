import { getDb } from '@/server/db';
import { json, route } from '@/server/http';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  await getDb();
  return json({ ok: true, name: 'figure-db', version: 2 });
});
