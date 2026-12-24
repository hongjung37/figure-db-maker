import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type OutputInfo } from 'sharp';
import type { Db } from './db';
import { boxes, figures, scenes } from './schema';
import { MEDIA_NAME } from '@/lib/backup';
import { uid } from '@/lib/domain';

export const MAX_UPLOAD = 25 * 1024 * 1024;
const NAME = MEDIA_NAME;

export class BadInput extends Error {}

/** media 폴더 밖으로 나가는 경로는 모두 거부한다 */
export function mediaPath(dir: string, rel: string): string | null {
  return NAME.test(rel) ? path.join(dir, 'media', ...rel.split('/')) : null;
}

/** 저장해 둔 사진의 크기. 파일이 없거나 읽지 못하면 null */
export async function imageSize(dir: string, rel: string): Promise<{ width: number; height: number } | null> {
  const file = mediaPath(dir, rel);
  if (!file) return null;
  try {
    // 경로를 넘기면 sharp가 윈도우에서 파일을 잡고 있을 수 있다
    const { width, height } = await sharp(await fs.readFile(file)).metadata();
    return { width, height };
  } catch {
    return null;
  }
}

/** 업로드 이미지를 EXIF 방향대로 돌리고 크기를 제한해 WebP로 저장한다. 위치정보 등 메타데이터는 버려진다. */
export async function saveImage(dir: string, folder: 'scenes' | 'crops' | 'figures', input: Buffer, maxSide: number, cutout = false): Promise<{ rel: string; width: number; height: number }> {
  if (!input.length) throw new BadInput('빈 파일입니다.');
  if (input.length > MAX_UPLOAD) throw new BadInput('25MB 이하의 이미지를 올려 주세요.');
  let out: { data: Buffer; info: OutputInfo };
  try {
    out = await sharp(input, { limitInputPixels: 80_000_000 })
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new BadInput('읽을 수 없는 이미지입니다. JPG, PNG, WebP로 올려 주세요. 아이폰 HEIC 사진은 JPG로 바꿔야 합니다.');
  }
  const rel = `${folder}/${uid()}${cutout ? '.cut' : ''}.webp`;
  const file = path.join(dir, 'media', ...rel.split('/'));
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, out.data);
  return { rel, width: out.info.width, height: out.info.height };
}

/** 어디서도 쓰지 않는 지 하루가 지난 파일을 지운다. 삭제 되돌리기가 가능하도록 바로 지우지 않는다. */
export async function sweepOrphans(db: Db, dir: string, olderThanMs = 24 * 3600 * 1000): Promise<number> {
  const used = new Set<string>();
  for (const r of await db.select({ a: scenes.image }).from(scenes)) used.add(r.a);
  for (const r of await db.select({ a: figures.image }).from(figures)) if (r.a) used.add(r.a);
  for (const r of await db.select({ a: boxes.crop }).from(boxes)) if (r.a) used.add(r.a);
  let removed = 0;
  for (const folder of ['scenes', 'crops', 'figures']) {
    const base = path.join(dir, 'media', folder);
    for (const f of await fs.readdir(base).catch(() => [] as string[])) {
      const rel = `${folder}/${f}`;
      if (used.has(rel) || !NAME.test(rel)) continue;
      const st = await fs.stat(path.join(base, f));
      if (Date.now() - st.mtimeMs < olderThanMs) continue;
      await fs.unlink(path.join(base, f)).catch(() => {});
      removed++;
    }
  }
  return removed;
}
