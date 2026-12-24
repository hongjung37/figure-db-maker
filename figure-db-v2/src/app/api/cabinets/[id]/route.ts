import { eq } from 'drizzle-orm';
import { listCabinets, updateCabinet } from '@/server/cabinets';
import { getDb } from '@/server/db';
import { fail, json, readJson, route, type Ctx } from '@/server/http';
import { cabinets } from '@/server/schema';
import { cabinetInput } from '@/lib/validate';
type C = Ctx<{ id: string }>;
export const PUT = route<C>(async (req, { params }) => {
  const { id } = await params;
  const input = await readJson(req, cabinetInput);
  const db = await getDb();
  if (!(await updateCabinet(db, id, input))) return fail('없는 진열장입니다.', 404);
  return json((await listCabinets(db)).find((c) => c.id === id));
});
export const DELETE = route<C>(async (_req, { params }) => {
  const r = await (await getDb()).delete(cabinets).where(eq(cabinets.id, (await params).id)).returning({ id: cabinets.id });
  return r.length ? json({ ok: true }) : fail('없는 진열장입니다.', 404);
});
