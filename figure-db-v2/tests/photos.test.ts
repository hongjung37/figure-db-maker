import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as figurePhotos } from '@/app/api/figures/[id]/photos/route';
import { POST as setImage } from '@/app/api/figures/[id]/image/route';
import { GET as photo } from '@/app/api/photos/[size]/[id]/route';
import { GET as unshotRoute } from '@/app/api/photos/unshot/route';
import { filterFigures, parseQuery, stringifyQuery } from '@/lib/query';
import { localBase, PREVIEW, toPhotos, toUnshot } from '@/lib/photos';
import { sajinjang } from '@/providers/remote/sajinjang';
import { getDb, type Db } from '@/server/db';
import { createFigures, listFigures, setMeta } from '@/server/figures';
import { startFakeSajinjang, type FakeSajinjang } from './fake-sajinjang';

const shot = (id: string, at: string | null, more: object = {}) => ({ id, at, burst: null, adobe: null, ai: null, mine: null, decision: null, thumb: `/img/t/${id}`, ...more });
const ids = (l: { id: string }[]) => l.map((s) => s.id);

describe('사진장의 답 읽기', () => {
  it('최근 것부터 늘어놓고, 정리하기로 한 컷과 미리보기 없는 컷은 세기만 한다', () => {
    const p = toPhotos({ shots: 4, last_shot_at: '2026-03-02T10:00:00', character_photos_n: 9, group_shots: 2, photos: [shot('old', '2025-01-01T10:00:00'), shot('new', '2026-03-02T10:00:00'), shot('drop', '2026-03-01T10:00:00', { decision: 'drop' }), shot('blank', '2026-02-01T10:00:00', { thumb: null })] })!;
    expect(p).toMatchObject({ count: 4, characterCount: 9, groupCount: 2, lastAt: '2026-03-02T10:00:00' });
    expect(ids(p.recent)).toEqual(['new', 'old']);
    expect(p.best).toEqual([]);
  });
  it('베스트는 점수를 섞지 않고 내 점수, AI, 어도비 차례로 보며 비슷한 컷은 하나만 낸다', () => {
    const at = '2026-01-01T10:00:00';
    const p = toPhotos({ photos: [shot('adobe', at, { adobe: 99 }), shot('ai', at, { ai: 6, adobe: 10 }), shot('mine', at, { mine: 1, burst: 'b' }), shot('mine2', at, { mine: 0.5, burst: 'b' }), shot('none', at)] })!;
    // 몇 장 안 되면 비슷한 컷도 그대로 둔다
    expect(ids(p.best)).toEqual(['mine', 'mine2', 'ai', 'adobe']);
    expect(p.count).toBe(5);
    const more = [1, 2, 3, 4, 5, 6].map((n) => shot(`m${n}`, at, { mine: n, burst: `b${n}` }));
    expect(ids(toPhotos({ photos: [...more, shot('twin', at, { mine: 5.5, burst: 'b6' })] })!.best)).toEqual(['m6', 'm5', 'm4', 'm3', 'm2', 'm1']);
  });
  it('시계가 틀린 날짜는 쓰지 않고 맨 뒤에 둔다', () => {
    const p = toPhotos({ shots: 2, photos: [shot('wrong', '2019-01-01T00:00:00'), shot('ok', '2024-01-01T00:00:00')] })!;
    expect(p.recent).toEqual([{ id: 'ok', at: '2024-01-01T00:00:00' }, { id: 'wrong', at: null }]);
    expect(toPhotos({ photos: [shot('wrong', '2019-01-01T00:00:00')], last_shot_at: '2019-01-01T00:00:00' })!.lastAt).toBeNull();
  });
  it('많으면 앞의 몇 장만 넘기고, 이상한 id는 빼고, 모양이 다르면 null', () => {
    const many = Array.from({ length: 40 }, (_, i) => shot(`s${i}`, '2026-01-01T10:00:00'));
    expect(toPhotos({ shots: 40, photos: [...many, shot('../etc', '2026-01-02T10:00:00')] })!.recent).toHaveLength(PREVIEW);
    expect(ids(toPhotos({ photos: [shot('../etc', null)] })!.recent)).toEqual([]);
    for (const v of [null, [], { hello: 1 }, { photos: 'x' }]) expect(toPhotos(v)).toBeNull();
    expect(toUnshot({ certain: [{ id: 'a' }], check: [{ id: 'b' }] })).toEqual(['a']);
    expect(toUnshot({})).toBeNull();
  });
  it('이 컴퓨터 안의 http 주소만 받는다', () => {
    expect(localBase('http://127.0.0.1:3220/')).toBe('http://127.0.0.1:3220');
    expect(localBase('http://localhost:4000')).toBe('http://localhost:4000');
    for (const v of ['http://192.168.0.5:3220', 'https://127.0.0.1', 'http://127.0.0.1.evil.com', 'http://localhost@evil.com', 'http://a:b@127.0.0.1', 'file:///c:/', '127.0.0.1:3220', '']) expect(localBase(v)).toBeNull();
  });
});

describe('사진장 연동', () => {
  let db: Db;
  let app: FakeSajinjang;
  let a: string, b: string;
  const get = () => new Request('http://127.0.0.1/');
  const ctx = <T,>(p: T) => ({ params: Promise.resolve(p) });
  const post = (body: unknown) => new Request('http://127.0.0.1/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  beforeAll(async () => {
    app = await startFakeSajinjang();
    vi.stubEnv('FIGURE_DB_DATA', fs.mkdtempSync(path.join(process.env.FIGURE_DB_TEST_ROOT!, 'photos-')));
    db = await getDb();
    [a, b] = await createFigures(db, [{ name: '찍은 것' }, { name: '안 찍은 것' }]);
    app.figures[a] = { shots: 3, character: 3 };
    app.unshot = [b];
  });
  beforeEach(async () => {
    vi.stubEnv('FIGURE_DB_SAJINJANG_URL', app.url);
    app.mode = 'ok';
    app.asked.length = 0;
    await setMeta(db, 'settings', { photos: 'sajinjang' });
  });
  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
  const ask = async (id: string) => (await figurePhotos(get(), ctx({ id }))).json();

  it('켜야만 묻고, 처음에는 꺼져 있다', async () => {
    await setMeta(db, 'settings', {});
    expect(await ask(a)).toEqual({ state: 'off' });
    expect(await (await unshotRoute(get(), undefined)).json()).toEqual({ state: 'off' });
    expect((await photo(get(), ctx({ size: 'thumb', id: `${a}-0` }))).status).toBe(404);
    expect((await setImage(post({ photo: `${a}-0` }), ctx({ id: a }))).status).toBe(409);
    expect(app.asked).toEqual([]);
  });
  it('컷과 안 찍은 것을 받고 읽기만 한다', async () => {
    expect(await ask(a)).toMatchObject({ state: 'ok', count: 3, url: `${app.url}/#/figure/${a}` });
    expect(await ask('no-such')).toEqual({ state: 'unknown' });
    expect(await (await unshotRoute(get(), undefined)).json()).toEqual({ state: 'ok', ids: [b] });
    expect(app.asked.every((x) => x.startsWith('GET '))).toBe(true);
  });
  it('사진을 대신 받아 주되 사진만, 정해진 주소에서만 받는다', async () => {
    const r = await photo(get(), ctx({ size: 'view', id: `${a}-1` }));
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(r.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    app.asked.length = 0;
    expect((await photo(get(), ctx({ size: 'view', id: '../api/home' }))).status).toBe(404);
    expect((await photo(get(), ctx({ size: 'raw', id: `${a}-1` }))).status).toBe(404);
    expect(app.asked).toEqual([]);
    expect((await photo(get(), ctx({ size: 'thumb', id: 'none' }))).status).toBe(502);
    app.mode = 'other';
    expect((await photo(get(), ctx({ size: 'thumb', id: `${a}-1` }))).status).toBe(502);
  });
  it('꺼졌거나, 느리거나, 다른 프로그램이거나, 밖의 주소면 사진 칸만 접는다', async () => {
    for (const mode of ['other', 'moved', 'slow'] as const) {
      app.mode = mode;
      const t = Date.now();
      expect(await ask(a), mode).toEqual({ state: 'down' });
      expect(Date.now() - t).toBeLessThan(4000);
    }
    app.mode = 'other';
    expect(await sajinjang.check()).toMatchObject({ ok: false, reason: expect.stringContaining('사진장이 아니거나') });
    vi.stubEnv('FIGURE_DB_SAJINJANG_URL', 'http://192.168.0.5:3220');
    expect(await ask(a)).toEqual({ state: 'down' });
    expect(await sajinjang.check()).toMatchObject({ ok: false, reason: expect.stringContaining('127.0.0.1') });
    vi.stubEnv('FIGURE_DB_SAJINJANG_URL', 'http://127.0.0.1:3218');
    expect(await ask(a)).toEqual({ state: 'down' });
    expect(await sajinjang.check()).toEqual({ ok: false, reason: '사진장(127.0.0.1:3218)이 꺼져 있습니다' });
  });
  it('찍은 사진을 대표 사진으로 저장하고, 받지 못하면 그대로 둔다', async () => {
    expect((await setImage(post({ photo: 'none' }), ctx({ id: b }))).status).toBe(422);
    expect((await listFigures(db, [b]))[0].image).toBeNull();
    const f = await (await setImage(post({ photo: `${a}-0` }), ctx({ id: b }))).json();
    expect(f).toMatchObject({ imageW: 1400, imageH: 933, image: expect.stringMatching(/^figures\/\w+\.webp$/) });
    expect((await setImage(post({ photo: '../x' }), ctx({ id: b }))).status).toBe(422);
    expect((await setImage(post({ url: 'http://127.0.0.1:3220/img/v/x' }), ctx({ id: b }))).status).toBe(422);
  });
});

it("'안 찍음'은 주소에 남고, 목록을 모르면 거르지 않으며, 굿즈 탭에는 없다", () => {
  const q = parseQuery(new URLSearchParams('unshot=1'));
  const list = [{ id: 'a' }, { id: 'b' }] as Parameters<typeof filterFigures>[0];
  expect(stringifyQuery(q)).toBe('unshot=1');
  expect(ids(filterFigures(list, q, undefined, new Set(['b'])))).toEqual(['b']);
  expect(filterFigures(list, q)).toHaveLength(2);
  expect(parseQuery(new URLSearchParams('tab=goods&unshot=1')).unshot).toBe(false);
});
