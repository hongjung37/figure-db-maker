import { z } from 'zod';
import { savePlacements } from '@/server/cabinets';
import { getDb } from '@/server/db';
import { json, readJson, route, type Ctx } from '@/server/http';
import { placementInput } from '@/lib/validate';
const list = z.array(placementInput).max(1000);
const input = z.union([list, z.object({ placements: list, back: list })]);
export const PUT = route<Ctx<{ id: string }>>(async (req, { params }) => {
  const body = await readJson(req, input);
  const { placements, back } = Array.isArray(body) ? { placements: body, back: [] } : body;
  return json(await savePlacements(await getDb(), (await params).id, placements, back));
});
