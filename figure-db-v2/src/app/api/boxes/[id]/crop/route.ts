import { eq } from 'drizzle-orm';
import { cutoutWithFallback, CutoutError } from '@/server/cutout';
import { dataDir, getDb } from '@/server/db';
import { fail, json, route, type Ctx } from '@/server/http';
import { saveImage } from '@/server/media';
import { setCrop } from '@/server/scenes';
import { boxes } from '@/server/schema';
import { getSettings } from '@/server/settings';

/**
 * 브라우저 Canvas가 잘라 낸 이미지를 받아 저장한다.
 * ?cutout=1 배경까지 지운다. 연결된 피규어가 있으면 대표 사진으로도 쓰고, 그 피규어를 figureId로 알려 준다.
 * 고른 배경 지우기를 못 써서 로컬 방식으로 바꿨으면 note에 이유를 담는다.
 */
export const PUT = route<Ctx<{ id: string }>>(async (req, { params }) => {
  const { id } = await params;
  const db = await getDb();
  const [box] = await db.select().from(boxes).where(eq(boxes.id, id));
  if (!box) return fail('저장되지 않은 박스입니다. 잠시 뒤 다시 시도해 주세요.', 404);
  let input: Buffer = Buffer.from(await req.arrayBuffer());
  const cutout = new URL(req.url).searchParams.get('cutout') === '1';
  let note = '';
  if (cutout) {
    try {
      ({ data: input, note } = await cutoutWithFallback((await getSettings(db)).matting, input));
    } catch (e) {
      if (e instanceof CutoutError) return fail(e.message, 422);
      throw e;
    }
  }
  const img = await saveImage(dataDir(), 'crops', input, 1400, cutout);
  // 배경을 지우는 데 몇 초가 걸리기도 한다. 그 사이에 바뀐 연결을 따르도록 박스를 다시 읽는다
  const done = await setCrop(db, box, img);
  if (!done) return fail('그 사이에 지운 박스입니다.', 404);
  return json({ crop: img.rel, width: img.width, height: img.height, figureId: done.figureId, note });
});
