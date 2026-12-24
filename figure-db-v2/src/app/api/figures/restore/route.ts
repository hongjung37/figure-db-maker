import { z } from 'zod';
import { getDb } from '@/server/db';
import { restoreFigures } from '@/server/figures';
import { json, readJson, route } from '@/server/http';
import type { FigureView } from '@/lib/domain';
import { figureSnapshot } from '@/lib/validate';
export const POST = route(async (req) => {
  const list = await readJson(req, z.array(figureSnapshot).min(1).max(5000));
  return json({ restored: await restoreFigures(await getDb(), list as unknown as FigureView[]) });
});
