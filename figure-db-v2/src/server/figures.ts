import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { uid, type Figure, type FigureView, type Payment, type PaymentKind, type Placement } from '@/lib/domain';
import { autoPurchase, purchaseOf } from '@/lib/purchase';
import type { figureCreate, figureUpdate } from '@/lib/validate';
import { putBack, type Tx } from './cabinets';
import type { Db } from './db';
import { boxes, figures, meta, payments, placements, tiers } from './schema';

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
 * 결제 내역을 따로 적지 않은 보유품은 구매가·구매일로 '구매' 한 건을 만들어 월별 지출과 맞춘다. 배송비만 적은 것도 그렇다.
 * 예약금·잔금이나 '구매'를 직접 적었으면 손대지 않는다. auto는 바꾸기 전에 저절로 만들어 둔 건의 id.
 */
async function syncPurchase(tx: Tx, id: string, auto?: string): Promise<void> {
  const [f] = await tx.select().from(figures).where(eq(figures.id, id));
  if (!f) return;
  const list = await tx.select().from(payments).where(eq(payments.figureId, id));
  const want = purchaseOf(f as Figure);
  if (auto && want) await tx.update(payments).set(want).where(eq(payments.id, auto));
  else if (auto) await tx.delete(payments).where(eq(payments.id, auto));
  else if (want && list.every((p) => p.kind === 'shipping')) await tx.insert(payments).values({ id: uid(), figureId: id, kind: 'full', ...want });
}

async function writePayments(tx: Tx, figureId: string, list: NonNullable<z.infer<typeof figureUpdate>['payments']>): Promise<void> {
  await tx.delete(payments).where(eq(payments.figureId, figureId));
  if (list.length) await tx.insert(payments).values(list.map((p) => ({ id: uid(), figureId, kind: p.kind, amount: p.amount, dueDate: p.dueDate, paidDate: p.paidDate })));
}

/** 진열은 보유 중인 것만. 팔거나 예약으로 바꾸면 선반에서 내리고, 내린 자리를 돌려준다. */
async function dropPlacement(tx: Tx, id: string, status?: string): Promise<Placement[]> {
  return status && status !== 'owned' ? tx.delete(placements).where(eq(placements.figureId, id)).returning() : [];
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

/** back은 상태를 되돌릴 때 다시 놓을 자리. 앞서 돌려준 lifted를 그대로 받는다. */
export async function updateFigures(db: Db, ids: string[], patch: z.infer<typeof figureUpdate>, back: Placement[] = []): Promise<{ updated: number; lifted: Placement[] }> {
  const { payments: pays, ...fields } = patch;
  let updated = 0;
  const lifted: Placement[] = [];
  await db.transaction(async (tx) => {
    for (const id of ids) {
      const [was] = await tx.select().from(figures).where(eq(figures.id, id));
      if (!was) continue;
      const auto = pays ? undefined : autoPurchase(was as Figure, (await tx.select().from(payments).where(eq(payments.figureId, id))) as Payment[]);
      await tx.update(figures).set({ ...fields, updatedAt: new Date().toISOString() }).where(eq(figures.id, id));
      updated++;
      if (pays) await writePayments(tx, id, pays);
      await syncPurchase(tx, id, auto?.id);
      lifted.push(...(await dropPlacement(tx, id, fields.status)));
    }
    await putBack(tx, back);
  });
  return { updated, lifted };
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
      if (placement) await putBack(tx, [{ figureId: f.id, ...placement }]);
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
