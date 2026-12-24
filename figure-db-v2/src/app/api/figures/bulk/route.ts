import { z } from 'zod';
import { getDb } from '@/server/db';
import { deleteFigures, updateFigures } from '@/server/figures';
import { json, readJson, route } from '@/server/http';
import { figurePatch, placementInput } from '@/lib/validate';
const ids = z.array(z.string().max(64)).min(1).max(5000);
const input = z.union([z.object({ ids, delete: z.literal(true) }), z.object({ ids, patch: figurePatch, back: z.array(placementInput).max(5000).optional() })]);
export const POST = route(async (req) => {
  const body = await readJson(req, input);
  const db = await getDb();
  if ('delete' in body) return json({ removed: await deleteFigures(db, body.ids) });
  return json(await updateFigures(db, body.ids, body.patch, body.back));
});
