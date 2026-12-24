import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/server/db';
import { fail, json, readJson, route, type Ctx } from '@/server/http';
import { getScene } from '@/server/scenes';
import { scenes } from '@/server/schema';
type C = Ctx<{ id: string }>;
export const GET = route<C>(async (_req, { params }) => {
  const s = await getScene(await getDb(), (await params).id);
  return s ? json(s) : fail('없는 사진입니다.', 404);
});
export const PATCH = route<C>(async (req, { params }) => {
  const { title } = await readJson(req, z.object({ title: z.string().trim().min(1, '제목을 입력하세요').max(60) }));
  const { id } = await params;
  const db = await getDb();
  await db.update(scenes).set({ title }).where(eq(scenes.id, id));
  const s = await getScene(db, id);
  return s ? json(s) : fail('없는 사진입니다.', 404);
});
export const DELETE = route<C>(async (_req, { params }) => {
  const r = await (await getDb()).delete(scenes).where(eq(scenes.id, (await params).id)).returning({ id: scenes.id });
  return r.length ? json({ ok: true }) : fail('없는 사진입니다.', 404);
});
