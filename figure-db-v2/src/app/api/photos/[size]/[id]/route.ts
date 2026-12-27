import { shotId } from '@/lib/photos';
import { PhotosError } from '@/providers/types';
import { getDb } from '@/server/db';
import { fail, route, type Ctx } from '@/server/http';
import { photosOf } from '@/server/photos';
export const dynamic = 'force-dynamic';
/** 사진 앱의 사진을 대신 받아 준다. 브라우저는 이 서버하고만 이야기한다 */
export const GET = route<Ctx<{ size: string; id: string }>>(async (_req, { params }) => {
  const { size, id } = await params;
  const from = await photosOf(await getDb());
  if (!from || (size !== 'thumb' && size !== 'view') || !shotId.safeParse(id).success) return fail('없는 사진입니다.', 404);
  try {
    const { data, type } = await from.image(id, size);
    // 같은 id의 사진도 보정하면 바뀌므로 오래 두지 않는다. 다른 사이트는 이 사진을 끼워 넣을 수 없다
    return new Response(new Uint8Array(data), { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' } });
  } catch (e) {
    if (e instanceof PhotosError) return fail(`${e.message}.`, 502);
    throw e;
  }
});
