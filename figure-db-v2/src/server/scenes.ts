import { and, desc, eq, inArray, isNull, ne, notInArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { Box, Scene, SceneSummary } from '@/lib/domain';
import type { boxInput } from '@/lib/validate';
import type { Tx } from './cabinets';
import type { Db } from './db';
import { imageSize } from './media';
import { boxes, figures, scenes } from './schema';

export async function listScenes(db: Db): Promise<SceneSummary[]> {
  const list = await db.select().from(scenes).orderBy(desc(scenes.createdAt), desc(scenes.isSample), desc(scenes.height));
  const bs = await db.select({ sceneId: boxes.sceneId, figureId: boxes.figureId }).from(boxes);
  return list.map((s) => {
    const mine = bs.filter((b) => b.sceneId === s.id);
    return { ...s, boxCount: mine.length, linkedCount: mine.filter((b) => b.figureId).length };
  });
}

export async function getScene(db: Db, id: string): Promise<Scene | null> {
  const [s] = await db.select().from(scenes).where(eq(scenes.id, id));
  if (!s) return null;
  const bs = await db.select().from(boxes).where(eq(boxes.sceneId, id));
  return { ...s, boxes: bs.map(({ sceneId: _s, ...b }) => b as Box) };
}

/** 새로 연결한 박스에 저장해 둔 썸네일을 대표 사진으로 쓴다. 이미 사진이나 그림이 있는 피규어는 그대로 둔다. */
export async function adoptCrops(tx: Db | Tx, dir: string, boxIds: string[]): Promise<void> {
  if (!boxIds.length) return;
  const rows = await tx.select({ crop: boxes.crop, figureId: figures.id }).from(boxes).innerJoin(figures, eq(figures.id, boxes.figureId)).where(and(inArray(boxes.id, boxIds), isNull(figures.image), isNull(figures.art)));
  for (const { crop, figureId } of rows) {
    const size = crop && (await imageSize(dir, crop));
    if (size) await tx.update(figures).set({ image: crop, imageW: size.width, imageH: size.height, updatedAt: new Date().toISOString() }).where(eq(figures.id, figureId));
  }
}

/**
 * 잘라 낸 사진을 박스에 적고, 연결된 피규어의 대표 사진으로 쓴다. 사진이 바뀐 피규어의 id를 돌려준다.
 * was는 자르기 전에 읽은 박스다. 자르는 사이에 박스가 지워졌으면 null이고, 다른 피규어로 바꿔 연결했으면 그 피규어에 사진이 없을 때만 넣는다.
 */
export async function setCrop(db: Db, was: { id: string; figureId: string | null }, img: { rel: string; width: number; height: number }): Promise<{ figureId: string | null } | null> {
  return db.transaction(async (tx) => {
    const [now] = await tx.select().from(boxes).where(eq(boxes.id, was.id));
    if (!now) return null;
    await tx.update(boxes).set({ crop: img.rel }).where(eq(boxes.id, now.id));
    if (!now.figureId) return { figureId: null };
    if (now.figureId !== was.figureId) {
      const [f] = await tx.select({ image: figures.image, art: figures.art }).from(figures).where(eq(figures.id, now.figureId));
      // 연결할 때 이 박스의 지난 썸네일을 받은 것이면 새것으로 바꾼다
      if (f.art || (f.image && f.image !== now.crop)) return { figureId: null };
    }
    await tx.update(figures).set({ image: img.rel, imageW: img.width, imageH: img.height, updatedAt: new Date().toISOString() }).where(eq(figures.id, now.figureId));
    return { figureId: now.figureId };
  });
}

/** 편집기의 박스 전체를 저장한다. 사진 밖으로 나간 부분은 잘라 내고, 한 피규어는 박스 하나에만 연결한다. */
export async function saveBoxes(db: Db, dir: string, sceneId: string, input: z.infer<typeof boxInput>[]): Promise<Box[] | null> {
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(scenes).where(eq(scenes.id, sceneId));
    if (!s) return null;
    const prev = new Map((await tx.select().from(boxes).where(eq(boxes.sceneId, sceneId))).map((b) => [b.id, b]));
    const seen = new Set<string>();
    const linked = new Set<string>();
    const wanted = input.map((b) => b.figureId).filter((v): v is string => !!v);
    const known = new Set(wanted.length ? (await tx.select({ id: figures.id }).from(figures).where(inArray(figures.id, wanted))).map((f) => f.id) : []);
    const next = input.flatMap((b) => {
      const x = Math.max(0, Math.min(s.width - 1, b.x));
      const y = Math.max(0, Math.min(s.height - 1, b.y));
      const w = Math.min(s.width, b.x + b.w) - x;
      const h = Math.min(s.height, b.y + b.h) - y;
      if (w < 2 || h < 2 || seen.has(b.id)) return [];
      seen.add(b.id);
      const figureId = b.figureId && known.has(b.figureId) && !linked.has(b.figureId) ? b.figureId : null;
      if (figureId) linked.add(figureId);
      return [{ ...b, x, y, w, h, figureId }];
    });
    const ids = next.map((b) => b.id);
    await tx.delete(boxes).where(ids.length ? and(eq(boxes.sceneId, sceneId), notInArray(boxes.id, ids)) : eq(boxes.sceneId, sceneId));
    if (linked.size) {
      await tx.update(boxes).set({ figureId: null }).where(and(inArray(boxes.figureId, [...linked]), ne(boxes.sceneId, sceneId)));
      await tx.update(boxes).set({ figureId: null }).where(eq(boxes.sceneId, sceneId));
    }
    for (const b of next) {
      const { id, crop, ...v } = b;
      if (prev.has(id)) await tx.update(boxes).set(v).where(and(eq(boxes.id, id), eq(boxes.sceneId, sceneId)));
      // 지웠다가 되돌린 박스는 새로 들어온다. 파일이 남아 있으면 썸네일도 돌려준다
      else await tx.insert(boxes).values({ ...v, id, crop: crop?.startsWith('crops/') && (await imageSize(dir, crop)) ? crop : null, sceneId }).onConflictDoNothing();
    }
    await adoptCrops(tx, dir, next.filter((b) => b.figureId && prev.get(b.id)?.figureId !== b.figureId).map((b) => b.id));
    const rows = await tx.select().from(boxes).where(eq(boxes.sceneId, sceneId));
    return rows.map(({ sceneId: _s, ...b }) => b as Box);
  });
}
