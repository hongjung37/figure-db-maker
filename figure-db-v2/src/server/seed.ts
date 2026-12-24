import fs from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { artSize } from '@/lib/art';
import { CATALOG } from '@/lib/catalog';
import { addMonths, todayISO, uid, type PaymentKind, type Status } from '@/lib/domain';
import type { Db } from './db';
import { boxes, cabinets, figures, meta, payments, placements, scenes, tiers } from './schema';
import sceneData from '../../seed/scenes.json';

interface SeedRow {
  key: string;
  art: string;
  status: Status;
  /** 구매 시점: [몇 달 전, 며칠] */
  bought?: [number, number];
  /** 발매 시점: 오늘 기준 [개월, 일] */
  release: [number, number];
  estimate?: number;
  price?: number;
  shop: string;
  hasBox?: boolean;
  rating?: number;
  note?: string;
  sold?: { price: number; at: [number, number] };
  /** [종류, 금액, 기한(개월,일), 납부(개월,일)] */
  pays?: [PaymentKind, number, [number, number] | null, [number, number] | null][];
}

const ROWS: SeedRow[] = [
  { key: 'serena', art: 'serena', status: 'owned', bought: [-10, 14], release: [-10, 12], estimate: 312000, shop: '피규어숲', hasBox: true, rating: 5, note: '첫 스케일 피규어. 지팡이 끝 구슬이 약하니 옮길 때 분리할 것.' },
  { key: 'rowen', art: 'rowen', status: 'owned', bought: [-7, 3], release: [-7, 1], estimate: 295000, shop: '피규어숲', hasBox: true, rating: 5, note: '세레나와 세트로 진열.' },
  { key: 'mir', art: 'mir', status: 'owned', bought: [-7, 21], release: [-8, 20], estimate: 80000, shop: '오로라 직영몰', hasBox: true, rating: 4 },
  { key: 'kai', art: 'kai', status: 'owned', bought: [-5, 9], release: [-5, 7], estimate: 205000, shop: '하비스테이션', hasBox: true, rating: 4 },
  { key: 'hound', art: 'hound', status: 'owned', bought: [-4, 18], release: [-6, 15], estimate: 150000, shop: '하비스테이션', hasBox: true, rating: 5, note: '관절 가동 범위가 넓다. 등 포탑 분리 가능.' },
  { key: 'haru', art: 'haru', status: 'owned', bought: [-9, 5], release: [-9, 2], estimate: 71000, shop: '라쿤토이즈 공식', hasBox: true, rating: 4 },
  { key: 'haru2', art: 'haru', status: 'owned', bought: [-1, 11], release: [-9, 2], price: 45000, estimate: 58000, shop: '중고 거래', hasBox: false, rating: 3, note: '박스 없는 중고. 교환용으로 보관.' },
  { key: 'dan', art: 'dan', status: 'owned', bought: [-9, 5], release: [-9, 2], estimate: 66000, shop: '라쿤토이즈 공식', hasBox: true, rating: 4 },
  { key: 'tori', art: 'tori', status: 'owned', bought: [-3, 24], release: [-4, 25], estimate: 42000, shop: '팝업스토어', hasBox: false, rating: 5 },
  { key: 'gran', art: 'gran', status: 'owned', bought: [-6, 27], release: [-12, 10], estimate: 74000, shop: '모형상회', hasBox: true, rating: 4, note: '먹선, 무광 마감 완료.' },
  { key: 'nagi', art: 'nagi', status: 'owned', bought: [-2, 8], release: [-2, 6], estimate: 189000, shop: '오로라 직영몰', hasBox: true, rating: 4 },
  { key: 'parang', art: 'parang', status: 'owned', bought: [-2, 15], release: [-2, 12], estimate: 64000, shop: '라쿤토이즈 공식', hasBox: true, rating: 4 },
  { key: 'ria', art: 'ria', status: 'owned', bought: [0, 4], release: [0, 2], estimate: 254000, shop: '피규어숲', hasBox: true, rating: 5 },
  { key: 'yuzu', art: 'yuzu', status: 'preorder', release: [1, 26], shop: '하비스테이션', pays: [['deposit', 40000, [-3, 10], [-3, 9]], ['balance', 196000, [1, 15], null]] },
  { key: 'granDesert', art: 'granDesert', status: 'preorder', release: [3, 20], shop: '모형상회', pays: [['deposit', 20000, [0, 28], null], ['balance', 72000, [3, 5], null]] },
  { key: 'setsu', art: 'setsu', status: 'preorder', release: [5, 30], shop: '피규어숲', note: '우산 분리형 파츠.', pays: [['deposit', 50000, [-1, 20], [-1, 18]], ['balance', 248000, [5, 10], null]] },
  { key: 'riaMini', art: 'riaMini', status: 'wish', release: [2, 28], shop: '' },
  { key: 'mochi', art: 'mochi', status: 'sold', bought: [-8, 16], release: [-8, 14], shop: '오로라 직영몰', hasBox: true, rating: 3, note: '자리가 부족해 정리.', sold: { price: 66000, at: [-1, 22] } },
];

const CABS = [
  {
    key: 'living',
    name: '거실 유리장',
    width: 80,
    depth: 33,
    finish: 'glass',
    tiers: [
      { height: 31, cells: 1, put: [['serena', 5, 11], ['rowen', 33, 10], ['ria', 62, 11]] },
      { height: 28, cells: 1, put: [['kai', 8, 12], ['mir', 30, 10], ['nagi', 61, 12]] },
      { height: 21, cells: 2, put: [['gran', 13, 13], ['hound', 52, 13]] },
    ],
  },
  {
    key: 'desk',
    name: '책상 위 미니장',
    width: 48,
    depth: 18,
    finish: 'wood',
    tiers: [
      { height: 13, cells: 1, put: [['tori', 6, 5], ['parang', 28, 6]] },
      { height: 11, cells: 2, put: [['dan', 8, 6], ['haru', 32, 6]] },
    ],
  },
] as const;

function rel([m, d]: readonly [number, number], today: string): string {
  const ym = addMonths(today.slice(0, 7), m);
  const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  return `${ym}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export async function insertSamples(db: Db, dir: string, today = todayISO()): Promise<void> {
  const now = new Date().toISOString();
  // 이미지 파일을 먼저 복사하고 DB는 한 번에 쓴다
  const files = new Map<string, string>();
  await fs.mkdir(path.join(dir, 'media', 'scenes'), { recursive: true });
  for (const s of sceneData) {
    const target = `scenes/${uid()}.webp`;
    await fs.copyFile(path.join('seed', s.file), path.join(dir, 'media', ...target.split('/')));
    files.set(s.file, target);
  }
  await db.transaction(async (tx) => {
    const ids = new Map<string, string>();
    for (const [i, r] of ROWS.entries()) {
      const p = CATALOG.find((c) => c.art === r.art)!;
      const size = artSize(r.art)!;
      const id = uid();
      ids.set(r.key, id);
      const price = r.price ?? p.price;
      const bought = r.bought ? rel(r.bought, today) : null;
      // 이번 달 구매일이 오늘보다 뒤면 오늘로 당긴다
      const purchaseDate = bought && bought > today ? today : bought;
      await tx.insert(figures).values({
        id,
        name: p.name, character: p.character, series: p.series, manufacturer: p.manufacturer, category: p.category, scale: p.scale, genre: p.genre,
        status: r.status,
        height: p.height, width: Math.round(((p.height * size.w) / size.h) * 10) / 10, depth: p.depth,
        shop: r.shop, purchaseDate, releaseDate: rel(r.release, today),
        price, estimate: r.estimate ?? null, soldPrice: r.sold?.price ?? null, soldDate: r.sold ? rel(r.sold.at, today) : null,
        hasBox: r.hasBox ?? null, rating: r.rating ?? null, note: r.note ?? '', art: r.art, isSample: true,
        createdAt: new Date(Date.parse(now) - i * 1000).toISOString(), updatedAt: now,
      });
      const pays = r.pays?.map(([kind, amount, due, paid]) => ({ kind, amount, dueDate: due && rel(due, today), paidDate: paid && rel(paid, today) })) ?? (purchaseDate ? [{ kind: 'full' as const, amount: price, dueDate: null, paidDate: purchaseDate }] : []);
      if (pays.length) await tx.insert(payments).values(pays.map((v) => ({ id: uid(), figureId: id, ...v })));
    }
    for (const [i, c] of CABS.entries()) {
      const cid = uid();
      await tx.insert(cabinets).values({ id: cid, name: c.name, width: c.width, depth: c.depth, finish: c.finish, sort: i, isSample: true });
      for (const [ti, t] of c.tiers.entries()) {
        const tid = uid();
        await tx.insert(tiers).values({ id: tid, cabinetId: cid, sort: ti, height: t.height, cells: t.cells });
        for (const [key, x, z] of t.put) await tx.insert(placements).values({ figureId: ids.get(key)!, tierId: tid, x, z });
      }
    }
    for (const s of sceneData) {
      const sid = uid();
      await tx.insert(scenes).values({ id: sid, title: s.title, image: files.get(s.file)!, width: s.width, height: s.height, isSample: true, createdAt: now });
      for (const b of s.boxes) {
        const row = ROWS.find((r) => r.key === b.key)!;
        await tx.insert(boxes).values({ id: uid(), sceneId: sid, x: b.x, y: b.y, w: b.w, h: b.h, label: CATALOG.find((c) => c.art === row.art)!.character, source: 'auto', confidence: b.confidence, figureId: ids.get(b.key)! });
      }
    }
  });
}

/** 샘플로 넣은 것만 지운다. 직접 추가한 데이터는 그대로 둔다. */
export async function clearSamples(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(scenes).where(eq(scenes.isSample, true));
    await tx.delete(figures).where(eq(figures.isSample, true));
    await tx.delete(cabinets).where(eq(cabinets.isSample, true));
  });
}

export async function seedIfEmpty(db: Db, dir: string): Promise<boolean> {
  const done = await db.select().from(meta).where(eq(meta.key, 'seeded'));
  if (done.length) return false;
  await insertSamples(db, dir);
  await db.insert(meta).values({ key: 'seeded', value: new Date().toISOString() });
  return true;
}
