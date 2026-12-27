import type { PhotosAnswer } from '@/lib/photos';
import { getDb } from '@/server/db';
import { json, route, type Ctx } from '@/server/http';
import { ask } from '@/server/photos';
export const dynamic = 'force-dynamic';
/** 이 피규어로 찍은 내 사진. 사진 앱이 꺼져 있어도 200으로 답한다 */
export const GET = route<Ctx<{ id: string }>>(async (_req, { params }) => {
  const { id } = await params;
  const answer: PhotosAnswer = await ask(await getDb(), async (p): Promise<PhotosAnswer> => {
    const v = await p.figure(id);
    return v ? { state: 'ok', url: p.link(id), ...v } : { state: 'unknown' };
  });
  return json(answer);
});
