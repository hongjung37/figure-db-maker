import { eq } from 'drizzle-orm';
import { getDb } from '@/server/db';
import { fail, json, route, type Ctx } from '@/server/http';
import { shares } from '@/server/schema';
import { sharePayload } from '@/server/shares';
type C = Ctx<{ id: string }>;
export const GET = route<C>(async (_req, { params }) => {
  const p = await sharePayload(await getDb(), (await params).id);
  return p ? json(p) : fail('없거나 삭제된 공유 링크입니다.', 404);
});
export const DELETE = route<C>(async (_req, { params }) => {
  await (await getDb()).delete(shares).where(eq(shares.id, (await params).id));
  return json({ ok: true });
});
