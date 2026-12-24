import { asc, eq, inArray, notInArray, and } from 'drizzle-orm';
import type { z } from 'zod';
import { uid, type Cabinet, type Finish, type Placement } from '@/lib/domain';
import type { cabinetInput } from '@/lib/validate';
import type { Db } from './db';
import { cabinets, figures, placements, tiers } from './schema';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function listCabinets(db: Db): Promise<Cabinet[]> {
  const cabs = await db.select().from(cabinets).orderBy(asc(cabinets.sort), asc(cabinets.id));
  const ts = await db.select().from(tiers).orderBy(asc(tiers.sort));
  const ps = await db.select().from(placements);
  return cabs.map((c) => {
    const mine = ts.filter((t) => t.cabinetId === c.id);
    const ids = new Set(mine.map((t) => t.id));
    return { id: c.id, name: c.name, width: c.width, depth: c.depth, finish: c.finish as Finish, isSample: c.isSample, tiers: mine.map(({ id, height, cells }) => ({ id, height, cells })), placements: ps.filter((p) => ids.has(p.tierId)) };
  });
}

type CabinetInput = z.infer<typeof cabinetInput>;

export async function createCabinet(db: Db, input: CabinetInput): Promise<string> {
  const id = uid();
  const count = (await db.select({ id: cabinets.id }).from(cabinets)).length;
  await db.transaction(async (tx) => {
    await tx.insert(cabinets).values({ id, name: input.name, width: input.width, depth: input.depth, finish: input.finish, sort: count });
    await tx.insert(tiers).values(input.tiers.map((t, i) => ({ id: uid(), cabinetId: id, sort: i, height: t.height, cells: t.cells })));
  });
  return id;
}

/** 층은 id로 맞춰 갱신한다. 사라진 층 위의 피규어는 미배치로 돌아간다. */
export async function updateCabinet(db: Db, id: string, input: CabinetInput): Promise<boolean> {
  return db.transaction(async (tx) => {
    const r = await tx.update(cabinets).set({ name: input.name, width: input.width, depth: input.depth, finish: input.finish }).where(eq(cabinets.id, id)).returning({ id: cabinets.id });
    if (!r.length) return false;
    const existing = new Set((await tx.select({ id: tiers.id }).from(tiers).where(eq(tiers.cabinetId, id))).map((t) => t.id));
    const keep = input.tiers.map((t) => t.id).filter((t) => existing.has(t));
    await tx.delete(tiers).where(keep.length ? and(eq(tiers.cabinetId, id), notInArray(tiers.id, keep)) : eq(tiers.cabinetId, id));
    for (const [i, t] of input.tiers.entries()) {
      if (existing.has(t.id)) await tx.update(tiers).set({ sort: i, height: t.height, cells: t.cells }).where(eq(tiers.id, t.id));
      else await tx.insert(tiers).values({ id: uid(), cabinetId: id, sort: i, height: t.height, cells: t.cells });
    }
    return true;
  });
}

/** 원래 자리로 돌려놓는다. 그 사이 팔았거나, 다른 곳에 놓았거나, 층이 사라졌으면 그대로 둔다. */
export async function putBack(tx: Tx, list: Placement[]): Promise<void> {
  for (const { figureId, tierId, x, z } of list) {
    const [f] = await tx.select({ id: figures.id }).from(figures).where(and(eq(figures.id, figureId), eq(figures.status, 'owned')));
    const [t] = await tx.select({ id: tiers.id }).from(tiers).where(eq(tiers.id, tierId));
    if (f && t) await tx.insert(placements).values({ figureId, tierId, x, z }).onConflictDoNothing();
  }
}

/**
 * 이 진열장의 배치를 통째로 바꾼다. 다른 진열장에 있던 피규어를 놓으면 옮겨 온다.
 * back은 옮겨 온 것을 되돌릴 때, 다른 진열장에 있던 원래 자리.
 */
export async function savePlacements(db: Db, cabinetId: string, list: Placement[], back: Placement[] = []): Promise<Placement[]> {
  return db.transaction(async (tx) => {
    const own = (await tx.select({ id: tiers.id }).from(tiers).where(eq(tiers.cabinetId, cabinetId))).map((t) => t.id);
    if (!own.length) return [];
    const known = new Set(
      list.length ? (await tx.select({ id: figures.id }).from(figures).where(and(inArray(figures.id, list.map((p) => p.figureId)), eq(figures.status, 'owned')))).map((f) => f.id) : [],
    );
    const seen = new Set<string>();
    const ok = list.filter((p) => own.includes(p.tierId) && known.has(p.figureId) && !seen.has(p.figureId) && seen.add(p.figureId));
    await tx.delete(placements).where(inArray(placements.tierId, own));
    if (ok.length) {
      await tx.delete(placements).where(inArray(placements.figureId, ok.map((p) => p.figureId)));
      await tx.insert(placements).values(ok.map(({ figureId, tierId, x, z }) => ({ figureId, tierId, x, z })));
    }
    await putBack(tx, back);
    return ok;
  });
}
