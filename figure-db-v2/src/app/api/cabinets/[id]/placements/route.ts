import { z } from 'zod';
import { savePlacements } from '@/server/cabinets';
import { getDb } from '@/server/db';
import { json, readJson, route, type Ctx } from '@/server/http';
import { placementInput } from '@/lib/validate';
export const PUT = route<Ctx<{ id: string }>>(async (req, { params }) => {
  const list = await readJson(req, z.array(placementInput).max(1000));
  return json(await savePlacements(await getDb(), (await params).id, list));
});
