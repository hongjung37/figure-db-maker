import { createCabinet, listCabinets } from '@/server/cabinets';
import { getDb } from '@/server/db';
import { json, readJson, route } from '@/server/http';
import { cabinetInput } from '@/lib/validate';
export const dynamic = 'force-dynamic';
export const GET = route(async () => json(await listCabinets(await getDb())));
export const POST = route(async (req) => {
  const input = await readJson(req, cabinetInput);
  const db = await getDb();
  const id = await createCabinet(db, input);
  return json((await listCabinets(db)).find((c) => c.id === id), 201);
});
