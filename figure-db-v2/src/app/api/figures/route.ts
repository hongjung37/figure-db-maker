import { getDb } from '@/server/db';
import { createFigures, listFigures } from '@/server/figures';
import { json, readJson, route } from '@/server/http';
import { figureCreate } from '@/lib/validate';
export const dynamic = 'force-dynamic';
export const GET = route(async () => json(await listFigures(await getDb())));
export const POST = route(async (req) => {
  const input = await readJson(req, figureCreate);
  const db = await getDb();
  const ids = await createFigures(db, [input]);
  return json((await listFigures(db, ids))[0], 201);
});
