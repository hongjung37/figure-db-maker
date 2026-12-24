import fs from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { pickIdentify } from '@/providers';
import { dataDir, getDb } from '@/server/db';
import { fail, json, route, type Ctx } from '@/server/http';
import { mediaPath } from '@/server/media';
import { fetchImage } from '@/server/remote-image';
import { boxes, scenes } from '@/server/schema';
import { getSettings } from '@/server/settings';

const LIMIT = 4;

/**
 * 박스만 잘라 식별기에 보내고 후보를 돌려준다. 저장은 하지 않는다.
 * 요금이 들 수 있는 요청이라 실패해도 다시 부르지 않는다.
 */
export const POST = route<Ctx<{ id: string }>>(async (_req, { params }) => {
  const db = await getDb();
  const provider = pickIdentify((await getSettings(db)).identify);
  if (!provider) return fail('데이터 > 연동에서 사진으로 제품 찾기를 먼저 켜 주세요.', 409);
  const [row] = await db.select().from(boxes).innerJoin(scenes, eq(boxes.sceneId, scenes.id)).where(eq(boxes.id, (await params).id));
  if (!row) return fail('저장되지 않은 박스입니다. 잠시 뒤 다시 시도해 주세요.', 404);
  const file = mediaPath(dataDir(), row.scenes.image);
  const photo = file && (await fs.readFile(file).catch(() => null));
  if (!photo) return fail('사진 파일이 data 폴더에서 사라졌습니다. 다시 올려 주세요.', 410);
  const left = Math.max(0, Math.floor(row.boxes.x));
  const top = Math.max(0, Math.floor(row.boxes.y));
  const width = Math.min(row.scenes.width - left, Math.ceil(row.boxes.w));
  const height = Math.min(row.scenes.height - top, Math.ceil(row.boxes.h));
  const crop = await sharp(photo).extract({ left, top, width, height }).resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer();

  const s = provider.check ? await provider.check() : { ok: true as const };
  if (!s.ok) return fail(`${s.reason}.`, 503);
  let hits;
  try {
    hits = await provider.identify(crop, LIMIT);
  } catch (e) {
    console.error(e);
    return fail(`${e instanceof Error ? e.message : '제품을 찾지 못했습니다'}.`, 502);
  }
  // 외부 주소는 나중에 사라지고, 화면에서 바로 열면 방문 기록이 남는다. 여기서 받아 사진 자체를 넘긴다.
  const withPhoto = await Promise.all(
    hits.map(async ({ thumbnail, ...h }) => {
      const data = thumbnail ? await fetchImage(thumbnail).catch((e) => (console.error(`썸네일을 받지 못했습니다: ${e instanceof Error ? e.message : e}`), null)) : null;
      return { ...h, photo: data ? `data:image/webp;base64,${data.toString('base64')}` : null };
    }),
  );
  return json({ provider: provider.name, hits: withPhoto });
});
