import { localBase, shotId, toPhotos, toUnshot } from '@/lib/photos';
import { PhotosError, type PhotoProvider } from '../types';

/** 짝이 되는 사진 앱 '사진장'. 다른 포트에서 돌리면 FIGURE_DB_SAJINJANG_URL로 알려 준다. */
const address = () => process.env.FIGURE_DB_SAJINJANG_URL || 'http://127.0.0.1:3220';
const DATA_MS = 2500;
/** 큰 사진은 처음 볼 때 원본에서 만드느라 조금 걸린다 */
const IMAGE_MS = 10_000;
const MAX_IMAGE = 20 * 1024 * 1024;
const IMAGE_TYPE = /^image\/(webp|jpeg|png)$/;

function base(): string {
  const b = localBase(address());
  if (!b) throw new PhotosError('사진장 주소(FIGURE_DB_SAJINJANG_URL)는 http://127.0.0.1이나 http://localhost로 시작해야 합니다');
  return b;
}

/** 읽기만 한다. 다른 주소로 돌려보내는 응답은 따라가지 않는다 */
async function get(path: string, ms: number): Promise<Response> {
  const root = base();
  const { host } = new URL(root);
  try {
    return await fetch(root + path, { signal: AbortSignal.timeout(ms), cache: 'no-store', redirect: 'error' });
  } catch (e) {
    throw new PhotosError(e instanceof Error && e.name === 'TimeoutError' ? `사진장(${host})이 응답하지 않습니다` : `사진장(${host})이 꺼져 있습니다`);
  }
}
async function data<T>(path: string, read: (body: unknown) => T | null): Promise<T> {
  const res = await get(path, DATA_MS);
  const v = res.ok ? read(await res.json().catch(() => null)) : null;
  if (v === null) throw new PhotosError(`${new URL(base()).host}의 응답을 읽지 못했습니다. 사진장이 아니거나 버전이 다릅니다`);
  return v;
}
const unshot = () => data('/api/figures/unshot', toUnshot);

export const sajinjang: PhotoProvider = {
  id: 'sajinjang',
  name: '사진장',
  about: '이 컴퓨터에서 도는 사진장에서 읽기만 합니다. 사진은 밖으로 나가지 않고, 공유 페이지와 백업에도 들어가지 않습니다.',
  async check() {
    try {
      await unshot();
      return { ok: true };
    } catch (e) {
      if (e instanceof PhotosError) return { ok: false, reason: e.message };
      throw e;
    }
  },
  link: (id) => `${base()}/#/figure/${encodeURIComponent(id)}`,
  async figure(id) {
    const path = `/api/figures/${encodeURIComponent(id)}`;
    const res = await get(path, DATA_MS);
    if (res.status === 404) return null;
    const v = res.ok ? toPhotos(await res.json().catch(() => null)) : null;
    if (!v) throw new PhotosError('사진장의 응답을 읽지 못했습니다');
    return v;
  },
  unshot,
  async image(id, size) {
    if (!shotId.safeParse(id).success) throw new PhotosError('없는 사진입니다');
    const res = await get(`/img/${size === 'thumb' ? 't' : 'v'}/${id}`, IMAGE_MS);
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!res.ok || !IMAGE_TYPE.test(type) || Number(res.headers.get('content-length') ?? 0) > MAX_IMAGE) {
      await res.body?.cancel();
      throw new PhotosError('사진장에서 사진을 받지 못했습니다');
    }
    try {
      return { data: Buffer.from(await res.arrayBuffer()), type };
    } catch {
      throw new PhotosError('사진을 받다가 사진장과 연결이 끊겼습니다');
    }
  },
};
