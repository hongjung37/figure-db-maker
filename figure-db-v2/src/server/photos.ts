import { pickPhotos } from '@/providers';
import { PhotosError, type PhotoProvider } from '@/providers/types';
import type { Db } from './db';
import { getSettings } from './settings';

/** 연결해 둔 사진 앱. 쓰지 않기로 했으면 null */
export const photosOf = async (db: Db): Promise<PhotoProvider | null> => pickPhotos((await getSettings(db)).photos);

/** 사진 앱에 묻는다. 연결하지 않았거나 꺼져 있는 것은 오류가 아니라 답의 하나로 돌려준다 */
export async function ask<T>(db: Db, fn: (p: PhotoProvider) => Promise<T>): Promise<T | { state: 'off' } | { state: 'down' }> {
  const p = await photosOf(db);
  if (!p) return { state: 'off' };
  try {
    return await fn(p);
  } catch (e) {
    if (e instanceof PhotosError) return { state: 'down' };
    throw e;
  }
}
