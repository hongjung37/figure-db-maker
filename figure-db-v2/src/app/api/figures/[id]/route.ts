import { getDb } from '@/server/db';
import { deleteFigures, listFigures, updateFigures } from '@/server/figures';
import { fail, json, readJson, route, type Ctx } from '@/server/http';
import { figureUpdate } from '@/lib/validate';
type C = Ctx<{ id: string }>;
export const GET = route<C>(async (_req, { params }) => {
  const [f] = await listFigures(await getDb(), [(await params).id]);
  return f ? json(f) : fail('없는 피규어입니다.', 404);
});
export const PATCH = route<C>(async (req, { params }) => {
  const { id } = await params;
  const patch = await readJson(req, figureUpdate);
  const db = await getDb();
  if (!(await updateFigures(db, [id], patch)).updated) return fail('이미 삭제된 피규어입니다.', 404);
  return json((await listFigures(db, [id]))[0]);
});
export const DELETE = route<C>(async (_req, { params }) => {
  const removed = await deleteFigures(await getDb(), [(await params).id]);
  return removed.length ? json({ removed }) : fail('이미 삭제된 피규어입니다.', 404);
});
