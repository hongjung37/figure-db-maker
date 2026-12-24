import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { dataDir, getDb } from '@/server/db';
import { fail, json, readJson, route } from '@/server/http';
import { figures } from '@/server/schema';
import { clearSamples, insertSamples } from '@/server/seed';
export const POST = route(async (req) => {
  const { action } = await readJson(req, z.object({ action: z.enum(['clear', 'restore']) }));
  const db = await getDb();
  if (action === 'clear') await clearSamples(db);
  else {
    if ((await db.select({ id: figures.id }).from(figures).where(eq(figures.isSample, true)).limit(1)).length) return fail('샘플이 이미 들어 있습니다.', 409);
    await insertSamples(db, dataDir());
  }
  return json({ ok: true });
});
