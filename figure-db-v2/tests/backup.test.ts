import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { getTableColumns, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import yazl from 'yazl';
import { BACKUP_VERSION, canonical, diffTables, parseBackup, rows, type BackupDoc, type TableName } from '@/lib/backup';
import { FOREIGN, isForeign, isKnownHost, refusal, UNKNOWN_HOST } from '@/lib/origin';
import { listCabinets, savePlacements } from '@/server/cabinets';
import { backupInfo, createBackup, deleteSaved, discardStaged, listSaved, openSaved, readZip, restoreStaged, reviewStaged, stageBackup } from '@/server/backup';
import { openDb, type Db } from '@/server/db';
import { createFigures, deleteFigures, listFigures, setMeta, updateFigures } from '@/server/figures';
import { mediaPath, saveImage } from '@/server/media';
import { getScene, listScenes } from '@/server/scenes';
import * as schema from '@/server/schema';
import { seedIfEmpty } from '@/server/seed';
import { getSettings } from '@/server/settings';
import { createShare, listShares } from '@/server/shares';

let db: Db;
let dir: string;
const fresh = async () => {
  const d = fs.mkdtempSync(path.join(process.env.FIGURE_DB_TEST_ROOT!, 'backup-'));
  return { d, db: await openDb(d) };
};
beforeEach(async () => {
  ({ d: dir, db } = await fresh());
  await seedIfEmpty(db, dir);
  await setMeta(db, 'settings', { owner: '홍길동', ignoredPairs: ['a|b'], vision: '' });
  await createShare(db, { title: '내 진열장', owner: '', message: '', hidePrices: true, statuses: ['owned'], showCabinets: true });
});
afterEach(() => vi.restoreAllMocks());

const pack = async (from = db, d = dir) => buffer(await createBackup(from, d));
const stage = (zip: Buffer, to = db, d = dir) => stageBackup(to, d, Readable.from([zip]));
/** 화면이 보는 모든 것 */
const look = async (x: Db) => ({ figures: await listFigures(x), cabinets: await listCabinets(x), scenes: await Promise.all((await listScenes(x)).map((s) => getScene(x, s.id))), shares: await listShares(x), settings: await getSettings(x) });
const mediaOf = (d: string) => (fs.readdirSync(path.join(d, 'media'), { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(d, 'media', f)).isFile()).sort();
const temp = (d: string) => (fs.existsSync(path.join(d, 'restore-tmp')) ? fs.readdirSync(path.join(d, 'restore-tmp')) : []);
async function zipWith(entries: Record<string, Buffer | string>): Promise<Buffer> {
  const z = new yazl.ZipFile();
  for (const [k, v] of Object.entries(entries)) z.addBuffer(Buffer.from(v), k);
  z.end();
  return buffer(z.outputStream);
}
async function open(zip: Buffer): Promise<BackupDoc> {
  const f = path.join(dir, 'open.zip');
  fs.writeFileSync(f, zip);
  return readZip(f);
}

describe('백업 형식', () => {
  it('DB의 모든 열을 담는다', () => {
    for (const k of Object.keys(rows) as TableName[]) expect(Object.keys(rows[k].shape).sort(), k).toEqual(Object.keys(getTableColumns(schema[k])).sort());
  });
  it('순서가 달라도 같은 내용이면 같다고 본다', async () => {
    const { tables: t } = await open(await pack());
    const shuffled = { ...t, figures: [...t.figures].reverse().map((f) => Object.fromEntries(Object.entries(f).reverse()) as typeof f) };
    expect(canonical(shuffled)).toBe(canonical(t));
    expect(diffTables(t, shuffled).same).toBe(true);
  });
  it('다른 파일, 새 버전, 어긋난 내용을 이유와 함께 거절한다', async () => {
    const doc = await open(await pack());
    const say = (d: unknown) => () => parseBackup(typeof d === 'string' ? d : JSON.stringify(d));
    const edit = (f: (d: BackupDoc) => void) => { const d = structuredClone(doc); f(d); return d; };
    expect(say('{')).toThrow('깨져 있습니다');
    expect(say({ figures: [] })).toThrow('전체 백업 파일이 아닙니다');
    expect(say({ ...doc, version: BACKUP_VERSION + 1, tables: null })).toThrow('더 새로운 버전');
    expect(say(edit((d) => { d.tables.figures[2].refUrl = 'javascript:alert(1)'; }))).toThrow('피규어 3번째, refUrl');
    expect(say(edit((d) => { d.tables.scenes[0].image = 'scenes/../../x.webp'; }))).toThrow('사진 1번째, image');
    expect(say(edit((d) => { d.tables.placements[1].figureId = d.tables.placements[0].figureId; }))).toThrow('두 곳에');
    expect(say(edit((d) => { d.tables.tiers[0].cabinetId = 'nope'; }))).toThrow('없는 진열장');
    expect(say(edit((d) => { d.files.pop(); }))).toThrow('사진 목록에');
    expect(say(edit((d) => { (d.tables.figures[0] as Record<string, unknown>).later = 1; }))).toThrow('피규어 1번째');
  });
});

describe('복원', () => {
  it('비어 있는 다른 컴퓨터에 그대로 옮긴다', async () => {
    const zip = await pack();
    const other = await fresh();
    const r = await stage(zip, other.db, other.d);
    expect(r.diff.groups.map((g) => [g.key, g.before, g.after, g.added.length])).toEqual([['figures', 0, 18, 18], ['cabinets', 0, 2, 2], ['scenes', 0, 2, 2], ['shares', 0, 1, 1]]);
    expect(r.diff.settings).toEqual(['이름', '의도한 중복 표시']);
    expect(r.photos).toEqual({ total: 2, added: 2 });
    expect(await listFigures(other.db)).toHaveLength(0);
    await restoreStaged(other.db, other.d, r.token, r.fingerprint);
    expect(await look(other.db)).toEqual(await look(db));
    for (const f of mediaOf(dir)) expect(fs.readFileSync(path.join(other.d, 'media', f)).equals(fs.readFileSync(path.join(dir, 'media', f)))).toBe(true);
    expect(temp(other.d)).toEqual([]);
    // 복원한 뒤에도 외래 키와 저장이 그대로 동작한다
    const f = (await listFigures(other.db)).find((x) => x.placement)!;
    await deleteFigures(other.db, [f.id]);
    expect((await listCabinets(other.db)).flatMap((c) => c.placements).some((p) => p.figureId === f.id)).toBe(false);
  });

  it('무엇이 바뀌는지 알려 주고, 저장본으로 다시 돌아온다', async () => {
    const zip = await pack();
    const before = await look(db);
    const [gone] = await deleteFigures(db, [(await listFigures(db)).find((f) => f.placement && f.box)!.id]);
    const [added] = await createFigures(db, [{ name: '새로 산 것' }]);
    const target = (await listFigures(db)).find((f) => !f.placement && f.status === 'preorder')!;
    await updateFigures(db, [target.id], { price: 1, note: '고침' });
    const cab = (await listCabinets(db))[1];
    await savePlacements(db, cab.id, cab.placements.slice(1));
    const mid = await look(db);

    const r = await stage(zip);
    const [f, c, s, sh] = r.diff.groups;
    expect(f).toMatchObject({ before: 18, after: 18, removed: ['새로 산 것'], added: [gone.name], changed: [{ name: target.name, what: ['구매가', '메모'] }] });
    expect(c.changed.map((x) => x.what)).toEqual([['배치'], ['배치']]);
    expect(s.changed).toMatchObject([{ what: ['박스'] }]);
    expect(sh).toMatchObject({ removed: [], added: [], changed: [] });
    expect(r.diff.same).toBe(false);
    expect(await look(db)).toEqual(mid);

    await restoreStaged(db, dir, r.token, r.fingerprint);
    expect(await look(db)).toEqual(before);
    const [saved, ...rest] = await listSaved(dir);
    expect(rest).toEqual([]);
    const back = await stageBackup(db, dir, await openSaved(dir, saved.name));
    expect(back.diff.groups[0]).toMatchObject({ added: ['새로 산 것'], removed: [gone.name] });
    await restoreStaged(db, dir, back.token, back.fingerprint);
    expect(await look(db)).toEqual(mid);
    expect((await listFigures(db)).some((x) => x.id === added)).toBe(true);
  });

  it('같은 상태면 바뀔 것이 없다고 한다', async () => {
    const r = await stage(await pack());
    expect(r.diff.same).toBe(true);
    expect(r.photos.added).toBe(0);
    await discardStaged(dir, r.token);
    expect(temp(dir)).toEqual([]);
    await expect(reviewStaged(db, dir, r.token)).rejects.toThrow('다시 골라');
  });

  it('쓰는 도중 실패하면 데이터와 사진이 시작 전과 같다', async () => {
    const img = await saveImage(dir, 'figures', fs.readFileSync('seed/desk.webp'), 200);
    await updateFigures(db, [(await listFigures(db))[0].id], { note: '백업 뒤 지울 것' });
    await db.run(sql`update figures set image = ${img.rel}, image_w = ${img.width}, image_h = ${img.height} where id = ${(await listFigures(db))[0].id}`);
    const zip = await pack();
    await db.run(sql`update figures set image = null, image_w = null, image_h = null`);
    fs.unlinkSync(mediaPath(dir, img.rel)!);
    await createFigures(db, [{ name: '지켜야 할 것' }]);
    const before = await look(db);
    const files = mediaOf(dir);

    const r = await stage(zip);
    expect(r.photos.added).toBe(1);
    // 표를 거의 다 바꾼 뒤 마지막 단계에서 DB가 거절하게 한다
    await db.run(sql`create trigger boom before insert on shares begin select raise(abort, 'boom'); end`);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(restoreStaged(db, dir, r.token, r.fingerprint)).rejects.toThrow('원래 데이터는 그대로');
    expect(await look(db)).toEqual(before);
    expect(mediaOf(dir)).toEqual(files);
    expect(await listSaved(dir)).toEqual([]);
    // 원인이 사라지면 같은 확인 결과로 다시 할 수 있다
    await db.run(sql`drop trigger boom`);
    await restoreStaged(db, dir, r.token, r.fingerprint);
    expect(fs.existsSync(mediaPath(dir, img.rel)!)).toBe(true);
  });

  it('직전 상태를 저장하지 못하면 시작하지 않는다', async () => {
    const zip = await pack();
    await createFigures(db, [{ name: '지켜야 할 것' }]);
    const before = await look(db);
    const r = await stage(zip);
    fs.writeFileSync(path.join(dir, 'backups'), '폴더 자리를 차지한 파일');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(restoreStaged(db, dir, r.token, r.fingerprint)).rejects.toThrow('원래 데이터는 그대로');
    expect(await look(db)).toEqual(before);
  });

  it('확인한 뒤 데이터가 바뀌면 복원하지 않고 다시 확인하게 한다', async () => {
    const zip = await pack();
    const r = await stage(zip);
    await createFigures(db, [{ name: '방금 추가' }]);
    await expect(restoreStaged(db, dir, r.token, r.fingerprint)).rejects.toMatchObject({ status: 409 });
    expect(await listFigures(db)).toHaveLength(19);
    const again = await reviewStaged(db, dir, r.token);
    expect(again.diff.groups[0].removed).toEqual(['방금 추가']);
    await restoreStaged(db, dir, again.token, again.fingerprint);
    expect(await listFigures(db)).toHaveLength(18);
  });

  it('이름이 같고 내용이 다른 사진은 덮어쓰지 않고 새 이름으로 넣는다', async () => {
    const zip = await pack();
    const [s] = await listScenes(db);
    const old = fs.readFileSync(mediaPath(dir, s.image)!);
    fs.writeFileSync(mediaPath(dir, s.image)!, '다른 내용');
    const r = await stage(zip);
    expect(r.diff.groups[2].changed).toEqual([{ name: s.title, what: ['사진'] }]);
    await restoreStaged(db, dir, r.token, r.fingerprint);
    const now = (await listScenes(db)).find((x) => x.id === s.id)!;
    expect(now.image).not.toBe(s.image);
    expect(fs.readFileSync(mediaPath(dir, now.image)!).equals(old)).toBe(true);
    expect(fs.readFileSync(mediaPath(dir, s.image)!, 'utf8')).toBe('다른 내용');
  });

  it('이미 없어진 사진이 있어도 백업하고 몇 개인지 알린다', async () => {
    const [s] = await listScenes(db);
    fs.unlinkSync(mediaPath(dir, s.image)!);
    expect(await backupInfo(db, dir)).toMatchObject({ photos: 1, missing: 1 });
    expect(await stage(await pack())).toMatchObject({ missing: 1, photos: { total: 1 }, diff: { same: true } });
  });

  it('잘리거나 바뀐 zip은 풀지 않고 흔적도 남기지 않는다', async () => {
    const zip = await pack();
    const doc = await open(zip);
    const media = Object.fromEntries(doc.files.map((f) => [`media/${f.name}`, fs.readFileSync(mediaPath(dir, f.name)!)]));
    const json = JSON.stringify(doc);
    const [first] = Object.keys(media);
    const flipped = Buffer.from(media[first]);
    flipped[100] ^= 1;
    const cases: [Buffer, string][] = [
      [zip.subarray(0, zip.length - 500), 'zip이 아닙니다'],
      [Buffer.from('안녕'), 'zip이 아닙니다'],
      [Buffer.alloc(0), 'zip이 아닙니다'],
      [await zipWith({ 'a.txt': 'x' }), '전체 백업 파일이 아닙니다'],
      [await zipWith({ 'backup.json': json, ...media, [first]: flipped }), '원래와 다릅니다'],
      [await zipWith({ 'backup.json': json }), '사진이 없습니다'],
    ];
    for (const [z, why] of cases) await expect(stage(z)).rejects.toThrow(why);
    expect(temp(dir)).toEqual([]);
    expect(await listFigures(db)).toHaveLength(18);
  });

  it('저장본 이름으로 다른 파일을 건드릴 수 없다', async () => {
    await expect(openSaved(dir, '../figure-db.sqlite')).rejects.toMatchObject({ status: 404 });
    await expect(deleteSaved(dir, '../figure-db.sqlite')).rejects.toMatchObject({ status: 404 });
    await expect(reviewStaged(db, dir, '../backups')).rejects.toMatchObject({ status: 404 });
  });
});

it('다른 사이트에서 온 요청을 가린다', () => {
  const h = (o: Record<string, string>) => isForeign(new Headers({ host: '127.0.0.1:3210', ...o }));
  expect(h({})).toBe(false);
  expect(h({ origin: 'http://127.0.0.1:3210', 'sec-fetch-site': 'same-origin' })).toBe(false);
  expect(h({ origin: 'https://evil.example' })).toBe(true);
  expect(h({ origin: 'null' })).toBe(true);
  expect(h({ 'sec-fetch-site': 'cross-site' })).toBe(true);
});

it('IP와 localhost, 허용한 이름으로 들어온 요청만 받는다', () => {
  for (const host of ['127.0.0.1:3210', 'localhost:3210', 'LOCALHOST', '[::1]:3210', '192.168.0.7:3210']) expect(isKnownHost(host, ''), host).toBe(true);
  for (const host of [null, '', 'evil.test', 'evil.test:3210', '127.0.0.1.evil.test', '127.0.0.1@evil.test', 'localhost.evil.test', '1.2.3.4.5', 'a b']) expect(isKnownHost(host, ''), String(host)).toBe(false);
  expect(isKnownHost('my-pc:3210', 'other, My-PC')).toBe(true);
  expect(isKnownHost('evil.test', 'other, My-PC,')).toBe(false);
  // 이름을 속이면 Origin과 Host가 같아 출처 검사만으로는 걸리지 않는다
  const spoofed = new Headers({ host: 'evil.test:3210', origin: 'http://evil.test:3210', 'sec-fetch-site': 'same-origin' });
  expect(isForeign(spoofed)).toBe(false);
  for (const m of ['GET', 'HEAD', 'POST']) expect(refusal(m, spoofed)).toBe(UNKNOWN_HOST);
  const other = new Headers({ host: '127.0.0.1:3210', origin: 'https://evil.example' });
  expect([refusal('GET', other), refusal('POST', other)]).toEqual([null, FOREIGN]);
});
