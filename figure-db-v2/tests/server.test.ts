import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { computeStats } from '@/lib/stats';
import { providers } from '@/providers';
import { localMatting } from '@/providers/local/matting';
import { localVision } from '@/providers/local/vision';
import { createCabinet, listCabinets, savePlacements, updateCabinet } from '@/server/cabinets';
import { openDb, type Db } from '@/server/db';
import { createFigures, deleteFigures, listFigures, restoreFigures, updateFigures } from '@/server/figures';
import { mediaPath, saveImage, sweepOrphans } from '@/server/media';
import { getScene, listScenes, saveBoxes, setCrop } from '@/server/scenes';
import { clearSamples, seedIfEmpty } from '@/server/seed';
import { createShare, sharePayload } from '@/server/shares';

let db: Db;
let dir: string;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(process.env.FIGURE_DB_TEST_ROOT!, 'server-'));
  db = await openDb(dir);
  await seedIfEmpty(db, dir);
});

describe('시드', () => {
  it('피규어 18개, 진열장 2개, 사진 2장을 넣고 두 번 넣지 않는다', async () => {
    expect(await seedIfEmpty(db, dir)).toBe(false);
    const f = await listFigures(db);
    expect(f).toHaveLength(18);
    expect(await listCabinets(db)).toHaveLength(2);
    const s = await listScenes(db);
    expect(s.map((x) => x.boxCount).sort()).toEqual([0, 8]);
    for (const x of s) expect(fs.existsSync(mediaPath(dir, x.image)!)).toBe(true);
    const st = computeStats(f, '2026-01-01');
    expect(st.owned).toBe(13);
    expect(st.depositUnpaid).toBeGreaterThan(0);
  });
  it('샘플 사진에서 네 개를 모두 찾는다', async () => {
    const s = (await listScenes(db)).find((x) => x.boxCount === 0)!;
    const stages: string[] = [];
    for await (const e of localVision.detect(fs.readFileSync(mediaPath(dir, s.image)!), s)) {
      if (e.type === 'stage') stages.push(e.key);
      else {
        expect(e.boxes).toHaveLength(4);
        for (const b of e.boxes) expect(b.x + b.w).toBeLessThanOrEqual(s.width + 1);
      }
    }
    expect(stages).toEqual(localVision.stages.map((x) => x.key));
  });
});

it('주소에서 뜻이 있는 글자가 폴더 이름에 있어도 그 폴더에 DB를 만든다', async () => {
  const d = path.join(process.env.FIGURE_DB_TEST_ROOT!, '진열장 #1 100%41');
  await createFigures(await openDb(d), [{ name: '시험' }]);
  expect(fs.existsSync(path.join(d, 'figure-db.sqlite'))).toBe(true);
});

describe('연결 하나를 나눠 쓰기', () => {
  it('저장이 겹쳐 들어와도 거절하지 않고 차례로 처리한다', async () => {
    const [cab] = await listCabinets(db);
    const [scene] = await listScenes(db);
    const boxes = (await getScene(db, scene.id))!.boxes;
    const all = await Promise.all(Array.from({ length: 8 }, () => [savePlacements(db, cab.id, cab.placements), saveBoxes(db, dir, scene.id, boxes), listFigures(db)]).flat());
    expect(all).toHaveLength(24);
    expect((await listCabinets(db))[0].placements).toHaveLength(cab.placements.length);
  });
  it('트랜잭션이 실패해도 다음 요청이 막히지 않고, 안에서 바깥 db를 부르면 멈추는 대신 알린다', async () => {
    await expect(db.transaction(async () => listFigures(db))).rejects.toMatchObject({ cause: { message: expect.stringContaining('tx를 써야') } });
    expect(await listFigures(db)).toHaveLength(18);
  });
});

describe('피규어', () => {
  it('구매가와 구매일이 월별 지출과 함께 움직인다', async () => {
    const [id] = await createFigures(db, [{ name: '새것', price: 1000, purchaseDate: '2026-01-02', status: 'owned' }]);
    const get = async () => (await listFigures(db, [id]))[0];
    expect((await get()).payments).toMatchObject([{ kind: 'full', amount: 1000, paidDate: '2026-01-02' }]);
    await updateFigures(db, [id], { price: 2000 });
    expect((await get()).payments).toMatchObject([{ amount: 2000 }]);
    await updateFigures(db, [id], { status: 'wish' });
    expect((await get()).payments).toEqual([]);
    await updateFigures(db, [id], { status: 'owned', payments: [{ kind: 'deposit', amount: 100, dueDate: null, paidDate: '2026-01-01' }, { kind: 'balance', amount: 1900, dueDate: '2026-02-01', paidDate: null }] });
    await updateFigures(db, [id], { price: 5000 });
    expect((await get()).payments.map((p) => p.amount)).toEqual([100, 1900]);
    await deleteFigures(db, [id]);
  });
  it('수량은 적지 않으면 1개이고, 지웠다가 되돌려도 남는다', async () => {
    const ids = await createFigures(db, [{ name: '낱개', category: 'goods' }, { name: '묶음', category: 'goods', quantity: 8 }]);
    const get = async () => (await Promise.all(ids.map((id) => listFigures(db, [id])))).map(([f]) => f?.quantity);
    expect(await get()).toEqual([1, 8]);
    const gone = await deleteFigures(db, ids);
    expect(await get()).toEqual([undefined, undefined]);
    await restoreFigures(db, gone);
    expect(await get()).toEqual([1, 8]);
    await deleteFigures(db, ids);
  });
  it('직접 적은 구매 내역은 지우거나 바꾸지 않는다', async () => {
    const paid = { kind: 'full' as const, amount: 5000, dueDate: null, paidDate: '2026-03-01' };
    const due = { kind: 'full' as const, amount: 7000, dueDate: '2026-09-01', paidDate: null };
    const ids = await createFigures(db, [
      { name: '예약, 미리 냄', status: 'preorder', price: 5000, payments: [paid] },
      { name: '예약, 낼 돈', status: 'preorder', payments: [due] },
      { name: '구매일 모름', status: 'owned', price: 5000, payments: [paid] },
      { name: '값이 다름', status: 'owned', price: 9000, purchaseDate: '2026-03-01', payments: [paid] },
    ]);
    const pays = async () => (await Promise.all(ids.map((id) => listFigures(db, [id])))).map(([f]) => f.payments);
    const want = [[paid], [due], [paid], [paid]];
    expect(await pays()).toMatchObject(want);
    await updateFigures(db, ids, { note: '메모' });
    await updateFigures(db, ids, { price: 8000 });
    expect(await pays()).toMatchObject(want);
    await deleteFigures(db, ids);
  });
  it('배송비를 더해도 구매 내역이 남고, 나눠 낸 내역을 적으면 그것으로 바뀐다', async () => {
    const [id] = await createFigures(db, [{ name: '배송비', status: 'owned', price: 1000, purchaseDate: '2026-01-02' }]);
    const get = async () => (await listFigures(db, [id]))[0].payments.map((p) => [p.kind, p.amount]);
    const pay = (kind: 'shipping' | 'deposit' | 'balance', amount: number) => ({ kind, amount, dueDate: null, paidDate: '2026-01-03' });
    await updateFigures(db, [id], { payments: [pay('shipping', 30)] });
    expect(await get()).toEqual([['full', 1000], ['shipping', 30]]);
    await updateFigures(db, [id], { price: 2000 });
    expect(await get()).toEqual([['full', 2000], ['shipping', 30]]);
    await updateFigures(db, [id], { payments: [pay('deposit', 500), pay('balance', 1500), pay('shipping', 30)] });
    expect(await get()).toEqual([['deposit', 500], ['balance', 1500], ['shipping', 30]]);
    await deleteFigures(db, [id]);
  });
  it('삭제를 되돌리면 결제, 배치, 박스 연결까지 돌아온다', async () => {
    const f = (await listFigures(db)).find((x) => x.box && x.placement)!;
    const removed = await deleteFigures(db, [f.id, '없는것']);
    expect(removed).toHaveLength(1);
    expect((await listFigures(db)).some((x) => x.id === f.id)).toBe(false);
    await restoreFigures(db, removed);
    expect((await listFigures(db, [f.id]))[0]).toEqual(f);
  });
  it('판매로 바꾸면 선반에서 내려온다', async () => {
    const f = (await listFigures(db)).find((x) => x.placement)!;
    await updateFigures(db, [f.id], { status: 'sold' });
    expect((await listFigures(db, [f.id]))[0].placement).toBeNull();
    await updateFigures(db, [f.id], { status: 'owned' });
  });
  it('여럿을 판매로 바꿨다가 되돌리면 있던 자리로 돌아온다', async () => {
    const two = (await listFigures(db)).filter((x) => x.placement).slice(0, 2);
    const ids = two.map((f) => f.id);
    const { updated, lifted } = await updateFigures(db, [...ids, '없는것'], { status: 'sold' });
    expect(updated).toBe(2);
    expect((await listFigures(db, ids)).map((f) => f.placement)).toEqual([null, null]);
    expect((await updateFigures(db, ids, { status: 'owned' }, lifted)).lifted).toEqual([]);
    for (const f of two) expect((await listFigures(db, [f.id]))[0].placement).toEqual(f.placement);
  });
});

describe('사진과 박스', () => {
  it('한 피규어는 박스 하나에만 연결된다', async () => {
    const [a, b] = await listScenes(db);
    const [f] = await createFigures(db, [{ name: '박스용' }]);
    const box = (id: string, figureId: string | null, x = 10) => ({ id, x, y: 10, w: 50, h: 50, label: '', source: 'manual' as const, confidence: null, figureId });
    const before = (await getScene(db, a.id))!.boxes;
    const beforeB = (await getScene(db, b.id))!.boxes;
    await saveBoxes(db, dir, a.id, [...before, box('n1', f), box('n2', f)]);
    expect((await getScene(db, a.id))!.boxes.filter((x) => x.figureId === f)).toHaveLength(1);
    await saveBoxes(db, dir, b.id, [...beforeB, box('n3', f)]);
    expect((await getScene(db, a.id))!.boxes.filter((x) => x.figureId === f)).toHaveLength(0);
    expect((await listFigures(db, [f]))[0].box?.sceneId).toBe(b.id);
    // 두 박스의 연결을 맞바꿔도 충돌하지 않는다
    const [g] = await createFigures(db, [{ name: '박스용 2' }]);
    await saveBoxes(db, dir, b.id, [box('n3', f), box('n4', g)]);
    const swapped = await saveBoxes(db, dir, b.id, [box('n3', g), box('n4', f)]);
    expect(swapped!.find((x) => x.id === 'n3')!.figureId).toBe(g);
    await saveBoxes(db, dir, a.id, before);
    await saveBoxes(db, dir, b.id, beforeB);
  });
  it('사진 밖으로 나간 박스는 자르고, 완전히 벗어난 것과 없는 피규어 연결은 버린다', async () => {
    const [s] = await listScenes(db);
    const keep = (await getScene(db, s.id))!.boxes;
    const base = { y: 0, w: 100, h: 100, label: '', source: 'manual' as const, confidence: null };
    const r = await saveBoxes(db, dir, s.id, [{ ...base, id: 'e1', x: s.width - 40, figureId: 'nope' }, { ...base, id: 'e2', x: s.width + 500, figureId: null }]);
    expect(r).toHaveLength(1);
    expect(r![0]).toMatchObject({ w: 40, figureId: null });
    await saveBoxes(db, dir, s.id, keep);
  });
  const picture = async (width: number, height: number) => saveImage(dir, 'crops', await sharp({ create: { width, height, channels: 3, background: '#345' } }).png().toBuffer(), 1000);
  const plain = (id: string, figureId: string | null = null, crop: string | null = null) => ({ id, x: 10, y: 10, w: 50, h: 50, label: '', source: 'manual' as const, confidence: null, figureId, crop });
  const photo = async (id: string) => (await listFigures(db, [id]))[0];
  it('썸네일을 저장한 박스를 연결하면 대표 사진이 되고, 이미 있는 사진과 그림은 바꾸지 않는다', async () => {
    const [s] = await listScenes(db);
    const keep = (await getScene(db, s.id))!.boxes;
    const [bare, drawn, own] = await createFigures(db, [{ name: '사진 없음' }, { name: '그림 있음', art: 'mk2' }, { name: '사진 있음' }]);
    const mine = await picture(20, 20);
    await saveBoxes(db, dir, s.id, [...keep, plain('c1'), plain('c2'), plain('c3', own)]);
    await setCrop(db, { id: 'c3', figureId: own }, mine);
    await saveBoxes(db, dir, s.id, [...keep, plain('c1'), plain('c2'), plain('c3')]);
    const [p1, p2] = [await picture(30, 60), await picture(40, 40)];
    expect(await setCrop(db, { id: 'c1', figureId: null }, p1)).toEqual({ figureId: null });
    await setCrop(db, { id: 'c2', figureId: null }, p2);
    await saveBoxes(db, dir, s.id, [...keep, plain('c1', bare), plain('c2', drawn), plain('c3')]);
    expect(await photo(bare)).toMatchObject({ image: p1.rel, imageW: 30, imageH: 60 });
    expect((await photo(drawn)).image).toBeNull();
    await saveBoxes(db, dir, s.id, [...keep, plain('c1'), plain('c2', own), plain('c3')]);
    expect((await photo(own)).image).toBe(mine.rel);
    await saveBoxes(db, dir, s.id, keep);
  });
  it('자르는 사이에 연결을 바꾸면 이전 피규어의 사진은 그대로다', async () => {
    const [s] = await listScenes(db);
    const keep = (await getScene(db, s.id))!.boxes;
    const [a, b, own] = await createFigures(db, [{ name: '이전' }, { name: '바꾼 것' }, { name: '제 사진' }]);
    const [first, second, third] = [await picture(20, 20), await picture(21, 21), await picture(22, 22)];
    await saveBoxes(db, dir, s.id, [...keep, plain('r1', a), plain('r2', own)]);
    const was = { id: 'r1', figureId: a };
    expect(await setCrop(db, was, first)).toEqual({ figureId: a });
    await setCrop(db, { id: 'r2', figureId: own }, second);
    // 지난 썸네일을 받은 b에는 새로 자른 것이 들어간다
    await saveBoxes(db, dir, s.id, [...keep, plain('r1', b), plain('r2', own)]);
    expect(await setCrop(db, was, third)).toEqual({ figureId: b });
    expect([(await photo(a)).image, (await photo(b)).image]).toEqual([first.rel, third.rel]);
    // 자기 사진이 있는 피규어로 바꿨으면 박스에만 남는다
    await saveBoxes(db, dir, s.id, [...keep, plain('r1', own)]);
    expect(await setCrop(db, was, first)).toEqual({ figureId: null });
    expect((await photo(own)).image).toBe(second.rel);
    await saveBoxes(db, dir, s.id, keep);
    expect(await setCrop(db, was, first)).toBeNull();
  });
  it('지웠다가 되돌린 박스는 썸네일도 돌아오고, 이미 있는 박스의 썸네일은 보낸 값으로 바뀌지 않는다', async () => {
    const [s] = await listScenes(db);
    const keep = (await getScene(db, s.id))!.boxes;
    const crop = async (id: string) => (await getScene(db, s.id))!.boxes.find((b) => b.id === id)?.crop;
    const { rel } = await picture(20, 20);
    await saveBoxes(db, dir, s.id, [...keep, plain('u1')]);
    await setCrop(db, { id: 'u1', figureId: null }, { rel, width: 20, height: 20 });
    await saveBoxes(db, dir, s.id, [...keep, plain('u1')]);
    expect(await crop('u1')).toBe(rel);
    await saveBoxes(db, dir, s.id, keep);
    await saveBoxes(db, dir, s.id, [...keep, plain('u1', null, rel)]);
    expect(await crop('u1')).toBe(rel);
    // 없는 파일이나 다른 폴더의 파일은 받지 않는다
    await saveBoxes(db, dir, s.id, [...keep, plain('u2', null, 'crops/none.webp'), plain('u3', null, s.image), plain('u4', null, '../figure-db.sqlite')]);
    expect([await crop('u2'), await crop('u3'), await crop('u4')]).toEqual([null, null, null]);
    await saveBoxes(db, dir, s.id, keep);
  });
  it('이미지가 아닌 파일은 거절하고, EXIF 방향을 반영해 저장한다', async () => {
    await expect(saveImage(dir, 'scenes', Buffer.from('hello'), 1000)).rejects.toThrow('읽을 수 없는');
    const img = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#888' } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await saveImage(dir, 'scenes', img, 1000)).toMatchObject({ width: 100, height: 200 });
  });
  it('media 밖의 경로를 막는다', () => {
    for (const p of ['../x.webp', 'scenes/../../a.webp', 'scenes/a.svg', '/etc/passwd', 'scenes\\a.webp']) expect(mediaPath(dir, p)).toBeNull();
  });
  it('쓰지 않는 파일만 지운다', async () => {
    const { rel } = await saveImage(dir, 'crops', await sharp({ create: { width: 9, height: 9, channels: 3, background: '#000' } }).png().toBuffer(), 100);
    expect(await sweepOrphans(db, dir)).toBe(0);
    expect(await sweepOrphans(db, dir, -1000)).toBeGreaterThan(0);
    expect(fs.existsSync(mediaPath(dir, rel)!)).toBe(false);
    for (const s of await listScenes(db)) expect(fs.existsSync(mediaPath(dir, s.image)!)).toBe(true);
  });
});

describe('진열장', () => {
  it('층을 지우면 그 층의 피규어만 미배치가 되고, 다른 장에 놓으면 옮겨 온다', async () => {
    const id = await createCabinet(db, { name: '시험', width: 50, depth: 30, finish: 'white', tiers: [{ id: 'x', height: 30, cells: 1 }, { id: 'y', height: 30, cells: 1 }] });
    const mine = async () => (await listCabinets(db)).find((c) => c.id === id)!;
    const [t1, t2] = (await mine()).tiers;
    const fs2 = (await listFigures(db)).filter((f) => f.placement).slice(0, 2);
    const wish = (await listFigures(db)).find((f) => f.status === 'wish')!;
    const saved = await savePlacements(db, id, [{ figureId: fs2[0].id, tierId: t1.id, x: 0, z: 0 }, { figureId: fs2[1].id, tierId: t2.id, x: 0, z: 0 }, { figureId: wish.id, tierId: t1.id, x: 0, z: 0 }, { figureId: fs2[0].id, tierId: t2.id, x: 0, z: 0 }]);
    expect(saved).toHaveLength(2);
    expect((await listCabinets(db)).flatMap((c) => c.placements).filter((p) => p.figureId === fs2[0].id)).toHaveLength(1);
    await updateCabinet(db, id, { name: '시험', width: 50, depth: 30, finish: 'white', tiers: [t2] });
    expect((await mine()).placements.map((p) => p.figureId)).toEqual([fs2[1].id]);
  });
  it('다른 장에서 가져온 것을 되돌리면 그 장의 원래 자리로 가고, 그 사이 생긴 것은 덮지 않는다', async () => {
    const tiers = [{ id: 'x', height: 30, cells: 1 }];
    const [a, b] = [await createCabinet(db, { name: '가', width: 50, depth: 30, finish: 'white', tiers }), await createCabinet(db, { name: '나', width: 50, depth: 30, finish: 'white', tiers })];
    const tier = async (id: string) => (await listCabinets(db)).find((c) => c.id === id)!.tiers[0].id;
    const at = async (id: string) => (await listCabinets(db)).find((c) => c.id === id)!.placements;
    const [f] = await createFigures(db, [{ name: '옮길 것', status: 'owned' }]);
    const home = { figureId: f, tierId: await tier(b), x: 7, z: 3 };
    await savePlacements(db, b, [home]);
    await savePlacements(db, a, [{ figureId: f, tierId: await tier(a), x: 0, z: 0 }]);
    expect(await at(b)).toEqual([]);
    await savePlacements(db, a, [], [home]);
    expect([await at(a), await at(b)]).toEqual([[], [home]]);
    // 이미 놓여 있거나, 층이 없거나, 보유 중이 아니면 그대로 둔다
    await savePlacements(db, a, [], [{ ...home, x: 40 }]);
    expect(await at(b)).toEqual([home]);
    await savePlacements(db, b, []);
    await savePlacements(db, a, [], [{ ...home, tierId: '없는층' }]);
    await updateFigures(db, [f], { status: 'sold' }, [home]);
    expect([await at(a), await at(b)]).toEqual([[], []]);
    await deleteFigures(db, [f]);
  });
});

describe('공유', () => {
  it('구매처·메모·결제는 절대 나가지 않고, 가격은 설정을 따른다', async () => {
    const cfg = { title: 't', owner: '', message: '', hidePrices: true, statuses: ['owned' as const], showCabinets: true };
    const p = (await sharePayload(db, await createShare(db, cfg)))!;
    const s = JSON.stringify(p);
    for (const k of ['shop', 'note', 'payments', 'refUrl', 'purchaseDate']) expect(s).not.toContain(`"${k}"`);
    expect(p.figures.every((f) => f.price === null && f.status === 'owned')).toBe(true);
    expect((await sharePayload(db, await createShare(db, { ...cfg, hidePrices: false })))!.figures.some((f) => f.price)).toBe(true);
    expect(await sharePayload(db, 'none')).toBeNull();
  });
});

describe('어댑터', () => {
  it('제품 검색과 Notion 파일은 네트워크 없이 동작한다', async () => {
    const real = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error('네트워크 호출 금지');
    };
    try {
      expect((await providers.search.search('ㅅㄹㄴ', 5))[0].character).toBe('세레나');
      const all = await listFigures(db);
      const r = await providers.sync.push(all);
      expect(r).toMatchObject({ dryRun: true });
      expect(r.pages).toHaveLength(all.length);
    } finally {
      globalThis.fetch = real;
    }
  });
  it('배경 지우기는 알파가 있는 이미지를 돌려준다', async () => {
    const blob = await sharp({ create: { width: 60, height: 90, channels: 3, background: '#a03020' } }).png().toBuffer();
    const img = await sharp({ create: { width: 160, height: 160, channels: 3, background: '#e8e8e8' } }).composite([{ input: blob, left: 50, top: 40 }]).png().toBuffer();
    const out = await localMatting.cutout(img);
    expect(Math.abs(out.width - 60)).toBeLessThan(6);
    expect((await sharp(out.data).metadata()).hasAlpha).toBe(true);
  });
});

it('샘플만 지우고 직접 추가한 것은 남긴다', async () => {
  const [id] = await createFigures(db, [{ name: '내 것' }]);
  await clearSamples(db);
  const left = await listFigures(db);
  expect(left.some((f) => f.id === id)).toBe(true);
  expect(left.some((f) => f.isSample)).toBe(false);
});
