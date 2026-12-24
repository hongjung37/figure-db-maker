import { and, desc, eq, inArray, ne, notInArray } from 'drizzle-orm';
import type { z } from 'zod';
import type { Box, Scene, SceneSummary } from '@/lib/domain';
import type { boxInput } from '@/lib/validate';
import type { Db } from './db';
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

/** 편집기의 박스 전체를 저장한다. 사진 밖으로 나간 부분은 잘라 내고, 한 피규어는 박스 하나에만 연결한다. */
export async function saveBoxes(db: Db, sceneId: string, input: z.infer<typeof boxInput>[]): Promise<Box[] | null> {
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
      const old = prev.get(b.id);
      const { id, ...v } = b;
      if (old) await tx.update(boxes).set(v).where(and(eq(boxes.id, id), eq(boxes.sceneId, sceneId)));
      else await tx.insert(boxes).values({ ...b, sceneId }).onConflictDoNothing();
    }
    const rows = await tx.select().from(boxes).where(eq(boxes.sceneId, sceneId));
    return rows.map(({ sceneId: _s, ...b }) => b as Box);
  });
}
