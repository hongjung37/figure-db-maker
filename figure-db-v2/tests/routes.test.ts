import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { PUT as cropBox } from '@/app/api/boxes/[id]/crop/route';
import { POST as identify } from '@/app/api/boxes/[id]/identify/route';
import { POST as addFigure } from '@/app/api/figures/route';
import { DELETE as removeImage } from '@/app/api/figures/[id]/image/route';
import { getDb, type Db } from '@/server/db';
import { createFigures, listFigures, setMeta } from '@/server/figures';
import { boxes, figures, scenes } from '@/server/schema';
import { startFakeV1, type FakeV1 } from './fake-v1';

let db: Db;
let v1: FakeV1;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string) => new Request('http://127.0.0.1/', { method });

beforeAll(async () => {
  v1 = await startFakeV1();
  vi.stubEnv('FIGURE_DB_V1_URL', v1.url);
  vi.stubEnv('FIGURE_DB_DATA', fs.mkdtempSync(path.join(process.env.FIGURE_DB_TEST_ROOT!, 'routes-')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db = await getDb();
  await setMeta(db, 'settings', { identify: 'legacy-gemini' });
});
afterAll(async () => {
  await v1.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('복원한 백업에 사진 밖 박스가 있어도 이유를 알려 주고, 걸친 박스는 사진 안만 보낸다', async () => {
  const [s] = await db.select().from(scenes);
  const base = { sceneId: s.id, w: 80, h: 80 };
  await db.insert(boxes).values([
    { ...base, id: 'out', x: s.width + 50, y: 10 },
    { ...base, id: 'edge', x: s.width - 40, y: -20 },
  ]);
  const out = await identify(req('POST'), ctx('out'));
  expect(out.status).toBe(422);
  expect((await out.json()).error).toContain('사진 밖');
  expect(v1.sent).toHaveLength(0);

  expect((await identify(req('POST'), ctx('edge'))).status).toBe(200);
  expect(v1.sent).toHaveLength(1);
});

it('사진을 다 받기 전에 박스의 연결이 바뀌면 바뀐 피규어에만 넣는다', async () => {
  const [s] = await db.select().from(scenes);
  const [a, b] = await createFigures(db, [{ name: '처음 연결' }, { name: '바꾼 연결' }]);
  await db.insert(boxes).values({ id: 'slow', sceneId: s.id, x: 1, y: 1, w: 80, h: 80, figureId: a });
  const png = await sharp({ create: { width: 30, height: 40, channels: 3, background: '#345' } }).png().toBuffer();
  const body = new ReadableStream({
    async pull(c) {
      await db.update(boxes).set({ figureId: b }).where(eq(boxes.id, 'slow'));
      c.enqueue(new Uint8Array(png));
      c.close();
    },
  }, { highWaterMark: 0 });
  const r = await cropBox(new Request('http://127.0.0.1/', { method: 'PUT', body, duplex: 'half' } as RequestInit), ctx('slow'));
  expect(await r.json()).toMatchObject({ figureId: b });
  expect((await listFigures(db, [a]))[0].image).toBeNull();
  expect((await listFigures(db, [b]))[0]).toMatchObject({ imageW: 30, imageH: 40 });
});

it('썸네일이 있는 박스에서 새 피규어를 만들면 그것이 대표 사진이 된다', async () => {
  const [s] = await db.select().from(scenes);
  const [{ crop }] = await db.select().from(boxes).where(eq(boxes.id, 'slow'));
  await db.insert(boxes).values({ id: 'made', sceneId: s.id, x: 1, y: 1, w: 80, h: 80, crop });
  const r = await addFigure(new Request('http://127.0.0.1/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '박스에서 만든 것', boxId: 'made' }) }), undefined);
  expect(await r.json()).toMatchObject({ image: crop, imageW: 30, box: { id: 'made' } });
});

it('대표 사진을 지우면 고친 시각도 바뀐다', async () => {
  const [f] = await listFigures(db);
  await db.update(figures).set({ image: 'figures/a.webp', imageW: 1, imageH: 1, updatedAt: '2020-01-01T00:00:00.000Z' }).where(eq(figures.id, f.id));
  const after = await (await removeImage(req('DELETE'), ctx(f.id))).json();
  expect(after.image).toBeNull();
  expect(after.updatedAt > '2020-01-02').toBe(true);
});
