import { sceneTitle, uid } from '@/lib/domain';
import { dataDir, getDb } from '@/server/db';
import { fail, json, route } from '@/server/http';
import { saveImage } from '@/server/media';
import { getScene, listScenes } from '@/server/scenes';
import { scenes } from '@/server/schema';
export const dynamic = 'force-dynamic';
export const GET = route(async () => json(await listScenes(await getDb())));
/** multipart: file, title */
export const POST = route(async (req) => {
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail('사진 파일을 골라 주세요.');
  const img = await saveImage(dataDir(), 'scenes', Buffer.from(await file.arrayBuffer()), 3200);
  if (img.width < 80 || img.height < 80) return fail('사진이 너무 작습니다. 긴 변이 80px 이상이어야 합니다.', 422);
  const title = String(form?.get('title') || sceneTitle(file.name)).trim().slice(0, 60);
  const db = await getDb();
  const id = uid();
  await db.insert(scenes).values({ id, title, image: img.rel, width: img.width, height: img.height, createdAt: new Date().toISOString() });
  return json(await getScene(db, id), 201);
});
