import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { dataDir, getDb } from '@/server/db';
import { listFigures } from '@/server/figures';
import { fail, json, readJson, route, type Ctx } from '@/server/http';
import { BadInput, saveImage } from '@/server/media';
import { fetchImage, RemoteImageError } from '@/server/remote-image';
import { figures } from '@/server/schema';
type C = Ctx<{ id: string }>;
async function store(id: string, read: () => Promise<Buffer>): Promise<Response> {
  const db = await getDb();
  if (!(await listFigures(db, [id])).length) return fail('없는 피규어입니다.', 404);
  const img = await saveImage(dataDir(), 'figures', await read(), 1400);
  await db.update(figures).set({ image: img.rel, imageW: img.width, imageH: img.height, updatedAt: new Date().toISOString() }).where(eq(figures.id, id));
  return json((await listFigures(db, [id]))[0]);
}
/** 본문은 이미지 바이트 그대로 */
export const PUT = route<C>(async (req, { params }) => store((await params).id, async () => Buffer.from(await req.arrayBuffer())));
/** 외부 주소의 사진을 내려받아 저장한다. 주소는 남기지 않는다 */
export const POST = route<C>(async (req, { params }) => {
  const { url } = await readJson(req, z.object({ url: z.url({ protocol: /^https?$/, error: 'http로 시작하는 사진 주소가 아닙니다' }).max(4000) }));
  return store((await params).id, () =>
    fetchImage(url, 1400).catch((e) => {
      throw new BadInput(`사진을 내려받지 못했습니다 (${e instanceof RemoteImageError ? e.message : '주소가 열리지 않습니다'}).`);
    }),
  );
});
export const DELETE = route<C>(async (_req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  await db.update(figures).set({ image: null, imageW: null, imageH: null, updatedAt: new Date().toISOString() }).where(eq(figures.id, id));
  return json((await listFigures(db, [id]))[0] ?? null);
});
