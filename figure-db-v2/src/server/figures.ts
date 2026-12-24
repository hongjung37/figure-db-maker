import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { uid, type Figure, type FigureView, type Payment, type PaymentKind } from '@/lib/domain';
import type { figureCreate, figureUpdate } from '@/lib/validate';
import type { Db } from './db';
import { boxes, figures, meta, payments, placements, tiers } from './schema';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type FigureRow = typeof figures.$inferInsert;

export async function listFigures(db: Db, ids?: string[]): Promise<FigureView[]> {
  if (ids && !ids.length) return [];
  const [rows, pays, places, links] = [
    await db.select().from(figures).where(ids ? inArray(figures.id, ids) : undefined).orderBy(desc(figures.createdAt), asc(figures.id)),
    await db.select().from(payments),
    await db.select({ figureId: placements.figureId, tierId: placements.tierId, x: placements.x, z: placements.z, cabinetId: tiers.cabinetId }).from(placements).innerJoin(tiers, eq(tiers.id, placements.tierId)),
    await db.select({ id: boxes.id, sceneId: boxes.sceneId, figureId: boxes.figureId }).from(boxes),
  ];
  const payBy = new Map<string, Payment[]>();
  for (const p of pays) payBy.set(p.figureId, [...(payBy.get(p.figureId) ?? []), { ...p, kind: p.kind as PaymentKind }]);
  const order: PaymentKind[] = ['full', 'deposit', 'balance', 'shipping'];
  for (const list of payBy.values()) list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.dueDate ?? a.paidDate ?? '').localeCompare(b.dueDate ?? b.paidDate ?? ''));
  const placeBy = new Map(places.map((p) => [p.figureId, p]));
  const boxBy = new Map(links.filter((b) => b.figureId).map((b) => [b.figureId!, b]));
  return rows.map((r) => {
    const p = placeBy.get(r.id);
    const b = boxBy.get(r.id);
    return {
      ...(r as Figure),
      payments: payBy.get(r.id) ?? [],
      placement: p ? { tierId: p.tierId, cabinetId: p.cabinetId, x: p.x, z: p.z } : null,
      box: b ? { id: b.id, sceneId: b.sceneId } : null,
    };
  });
}

/**
 * 결제 내역을 따로 적지 않은 보유품은 구매가·구매일로 '구매' 한 건을 만들어 월별 지출과 맞춘다.
 * 예약금·잔금처럼 직접 적은 내역이 있으면 손대지 않는다.
 */
async function syncPurchase(tx: Tx, id: string): Promise<void> {
  const [f] = await tx.select().from(figures).where(eq(figures.id, id));
  if (!f) return;
  const list = await tx.select().from(payments).where(eq(payments.figureId, id));
  if (list.some((p) => p.kind !== 'full') || list.length > 1) return;
  const should = (f.status === 'owned' || f.status === 'sold') && f.price != null && f.price > 0 && !!f.purchaseDate;
  if (should && list[0]) await tx.update(payments).set({ amount: f.price!, paidDate: f.purchaseDate }).where(eq(payments.id, list[0].id));
  else if (should) await tx.insert(payments).values({ id: uid(), figureId: id, kind: 'full', amount: f.price!, paidDate: f.purchaseDate });
  else if (list[0]) await tx.delete(payments).where(eq(payments.id, list[0].id));
}

async function writePayments(tx: Tx, figureId: string, list: NonNullable<z.infer<typeof figureUpdate>['payments']>): Promise<void> {
  await tx.delete(payments).where(eq(payments.figureId, figureId));
  if (list.length) await tx.insert(payments).values(list.map((p) => ({ id: uid(), figureId, kind: p.kind, amount: p.amount, dueDate: p.dueDate, paidDate: p.paidDate })));
}

/** 진열은 보유 중인 것만. 팔거나 예약으로 바꾸면 선반에서 내린다. */
async function dropPlacement(tx: Tx, id: string, status?: string): Promise<void> {
  if (status && status !== 'owned') await tx.delete(placements).where(eq(placements.figureId, id));
}

export async function createFigures(db: Db, inputs: z.infer<typeof figureCreate>[]): Promise<string[]> {
  const ids: string[] = [];
  const base = Date.now();
  await db.transaction(async (tx) => {
    for (const [i, input] of inputs.entries()) {
      const { payments: pays, boxId, ...fields } = input;
      const id = uid();
      const at = new Date(base + i).toISOString();
      await tx.insert(figures).values({ ...fields, id, createdAt: at, updatedAt: at });
      if (pays) await writePayments(tx, id, pays);
      await syncPurchase(tx, id);
      if (boxId) await tx.update(boxes).set({ figureId: id }).where(eq(boxes.id, boxId));
      ids.push(id);
    }
  });
  return ids;
}

export async function updateFigures(db: Db, ids: string[], patch: z.infer<typeof figureUpdate>): Promise<number> {
  const { payments: pays, ...fields } = patch;
  let n = 0;
  await db.transaction(async (tx) => {
    for (const id of ids) {
      const r = await tx.update(figures).set({ ...fields, updatedAt: new Date().toISOString() }).where(eq(figures.id, id)).returning({ id: figures.id });
      if (!r.length) continue;
      n++;
      if (pays) await writePayments(tx, id, pays);
      await syncPurchase(tx, id);
      await dropPlacement(tx, id, fields.status);
    }
  });
  return n;
}

/** 되돌리기에 쓸 스냅샷을 돌려준다 */
export async function deleteFigures(db: Db, ids: string[]): Promise<FigureView[]> {
  const snapshot = await listFigures(db, ids);
  if (snapshot.length) await db.delete(figures).where(inArray(figures.id, snapshot.map((f) => f.id)));
  return snapshot;
}

export async function restoreFigures(db: Db, list: FigureView[]): Promise<number> {
  await db.transaction(async (tx) => {
    for (const f of list) {
      const { payments: pays, placement, box, ...row } = f;
      await tx.insert(figures).values(row as FigureRow).onConflictDoNothing();
      for (const p of pays) await tx.insert(payments).values({ ...p, figureId: f.id }).onConflictDoNothing();
      // 그 사이 층이나 박스가 사라졌을 수 있다
      if (placement && (await tx.select().from(tiers).where(eq(tiers.id, placement.tierId))).length)
        await tx.insert(placements).values({ figureId: f.id, tierId: placement.tierId, x: placement.x, z: placement.z }).onConflictDoNothing();
      if (box) await tx.update(boxes).set({ figureId: f.id }).where(sql`${boxes.id} = ${box.id} and ${boxes.figureId} is null`);
    }
  });
  return list.length;
}

export async function getMeta<T>(db: Db, key: string, fallback: T): Promise<T> {
  const [r] = await db.select().from(meta).where(eq(meta.key, key));
  if (!r) return fallback;
  try {
    return JSON.parse(r.value) as T;
  } catch {
    return fallback;
  }
}
export async function setMeta(db: Db, key: string, value: unknown): Promise<void> {
  const v = JSON.stringify(value);
  await db.insert(meta).values({ key, value: v }).onConflictDoUpdate({ target: meta.key, set: { value: v } });
}
