import { expect, test, type Page } from '@playwright/test';
import { drag, getFigure, getScene, makeFigure, makeScene, rect } from './helpers';

const stage = (page: Page) => page.getByRole('application');
const boxes = (page: Page) => page.locator('svg [data-box]');
const outline = (page: Page) => boxes(page).first().locator('rect').first();
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^저장됨$/ })).toBeVisible();

test('박스를 그리고, 크기를 바꾸고, 되돌리고, 다시 한다', async ({ page, request }) => {
  const scene = await makeScene(request, '박스 편집');
  await page.goto(`/scan/${scene.id}`);
  const s = await rect(stage(page));
  const at = (fx: number, fy: number) => ({ x: s.x + s.width * fx, y: s.y + s.height * fy });

  await page.keyboard.press('n');
  await expect(page.getByText('피규어를 감싸도록 끌어 주세요')).toBeVisible();
  await drag(page, at(0.4, 0.3), at(0.55, 0.6));
  await expect(boxes(page)).toHaveCount(1);
  const drawn = await rect(outline(page));
  expect(Math.abs(drawn.x - at(0.4, 0).x)).toBeLessThan(4);
  expect(Math.abs(drawn.x + drawn.width - at(0.55, 0).x)).toBeLessThan(4);
  expect(Math.abs(drawn.y + drawn.height - at(0, 0.6).y)).toBeLessThan(4);

  // 오른쪽 아래 손잡이를 끌면 왼쪽 위는 그대로 있다
  const h = await rect(page.locator('[data-handle="se"]'));
  await drag(page, { x: h.x + h.width / 2, y: h.y + h.height / 2 }, at(0.65, 0.7));
  const bigger = await rect(outline(page));
  expect(Math.abs(bigger.x - drawn.x)).toBeLessThan(2);
  expect(Math.abs(bigger.y - drawn.y)).toBeLessThan(2);
  expect(Math.abs(bigger.x + bigger.width - at(0.65, 0).x)).toBeLessThan(4);

  // 안쪽을 끌면 크기는 그대로 옮겨진다
  await drag(page, { x: bigger.x + bigger.width / 2, y: bigger.y + bigger.height / 2 }, { x: bigger.x + bigger.width / 2 - 60, y: bigger.y + bigger.height / 2 - 30 });
  const moved = await rect(outline(page));
  expect(Math.abs(moved.x - (bigger.x - 60))).toBeLessThan(3);
  expect(Math.abs(moved.width - bigger.width)).toBeLessThan(2);
  await saved(page);
  const stored = (await getScene(request, scene.id)).boxes;
  expect(stored).toHaveLength(1);

  await page.keyboard.press('Control+z');
  await expect.poll(async () => Math.round((await rect(outline(page))).x)).toBe(Math.round(bigger.x));
  await page.keyboard.press('Control+z');
  await expect.poll(async () => Math.round((await rect(outline(page))).width)).toBe(Math.round(drawn.width));
  await page.keyboard.press('Control+z');
  await expect(boxes(page)).toHaveCount(0);
  await saved(page);
  expect((await getScene(request, scene.id)).boxes).toHaveLength(0);

  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+Shift+z');
  await expect(boxes(page)).toHaveCount(1);
  await saved(page);
  expect((await getScene(request, scene.id)).boxes[0]).toMatchObject({ x: stored[0].x, y: stored[0].y, w: stored[0].w, h: stored[0].h });
});

test('아주 빠르게 끌어도 손을 뗀 자리까지 저장된다', async ({ page, request }) => {
  const scene = await makeScene(request, '빠른 손');
  await page.goto(`/scan/${scene.id}`);
  const s = await rect(stage(page));
  const at = (fx: number, fy: number) => ({ x: s.x + s.width * fx, y: s.y + s.height * fy });
  await page.keyboard.press('n');
  await expect(page.getByText('피규어를 감싸도록 끌어 주세요')).toBeVisible();
  // 움직임과 손 떼기가 화면이 다시 그려지기 전에 한꺼번에 들어온다
  await stage(page).evaluate((el, [a, b, c]) => {
    const fire = (type: string, p: { x: number; y: number }) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: p.x, clientY: p.y }));
    el.setPointerCapture = () => {};
    fire('pointerdown', a);
    fire('pointermove', b);
    fire('pointermove', c);
    fire('pointerup', c);
  }, [at(0.4, 0.3), at(0.45, 0.4), at(0.6, 0.65)]);
  await expect(boxes(page)).toHaveCount(1);
  const r = await rect(outline(page));
  expect(Math.abs(r.x + r.width - at(0.6, 0).x)).toBeLessThan(4);
  expect(Math.abs(r.y + r.height - at(0, 0.65).y)).toBeLessThan(4);
});

test('지운 박스는 되돌릴 수 있고, 새로 열어도 남아 있다', async ({ page, request }) => {
  const scene = await makeScene(request, '박스 삭제');
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [{ id: `del-${scene.id}`, x: 100, y: 100, w: 300, h: 400, label: '시험', source: 'manual', confidence: null, figureId: null }] });
  await page.goto(`/scan/${scene.id}`);
  await page.getByRole('button', { name: '편집', exact: true }).click();
  await page.getByRole('button', { name: /시험/ }).click();
  await stage(page).focus();
  await page.keyboard.press('Delete');
  await expect(boxes(page)).toHaveCount(0);
  await page.getByRole('button', { name: /^되돌리기/ }).click();
  await expect(boxes(page)).toHaveCount(1);
  await saved(page);
  await page.reload();
  await expect(boxes(page)).toHaveCount(1);
});

test('저장하는 사이에 되돌려도 서버와 화면이 어긋나지 않는다', async ({ page, request }) => {
  const scene = await makeScene(request, '저장 중 되돌리기');
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [{ id: `race-${scene.id}`, x: 100, y: 100, w: 300, h: 400, label: '경합', source: 'manual', confidence: null, figureId: null }] });
  let started = () => {};
  const first = new Promise<void>((r) => (started = r));
  await page.route(`**/api/scenes/${scene.id}/boxes`, async (route) => {
    started();
    await new Promise((r) => setTimeout(r, 700));
    await route.continue();
  });
  await page.goto(`/scan/${scene.id}`);
  await page.getByRole('button', { name: '편집', exact: true }).click();
  await page.getByRole('button', { name: /경합/ }).click();
  await stage(page).focus();
  await page.keyboard.press('Delete');
  await first;
  await page.keyboard.press('Control+z');
  await expect(boxes(page)).toHaveCount(1);
  await saved(page);
  expect((await getScene(request, scene.id)).boxes).toHaveLength(1);
});

test('10MB가 넘는 사진도 잘리지 않고 올라간다', async ({ request }) => {
  // 압축되지 않는 무늬로 12MB짜리 PNG를 만든다
  const sharp = (await import('sharp')).default;
  const w = 2400;
  const h = 1700;
  const noise = Buffer.alloc(w * h * 3);
  for (let i = 0, x = 1; i < noise.length; i++) noise[i] = (x = (x * 1103515245 + 12345) & 0x7fffffff) >> 16;
  const png = await sharp(noise, { raw: { width: w, height: h, channels: 3 } }).png({ compressionLevel: 0 }).toBuffer();
  expect(png.length).toBeGreaterThan(11 * 1024 * 1024);
  const r = await request.post('/api/scenes', { multipart: { file: { name: 'big.png', mimeType: 'image/png', buffer: png } } });
  expect(r.status()).toBe(201);
  expect(await r.json()).toMatchObject({ width: w, height: h });
});

test('사진을 다시 열면 바꾼 제목과 다른 사진으로 옮긴 연결이 그대로다', async ({ page, request }) => {
  const tag = `다시${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, status: 'owned' });
  const [x, y] = [await makeScene(request, `${tag}가`), await makeScene(request, `${tag}나`)];
  const box = (id: string, label: string, figureId: string | null, at = 100) => ({ id, x: at, y: 100, w: 200, h: 300, label, source: 'manual', confidence: null, figureId });
  await request.put(`/api/scenes/${x.id}/boxes`, { data: [box(`xa-${x.id}`, tag, f.id), box(`xb-${x.id}`, '다른 박스', null, 500)] });
  await request.put(`/api/scenes/${y.id}/boxes`, { data: [box(`ya-${y.id}`, '빈 박스', null)] });
  // 새로고침 없이 화면 안에서만 오간다
  const open = async (id: string) => {
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '사진 스캔' }).click();
    await page.locator(`a[href^="/scan/${id}"]`).first().click();
    await page.getByRole('button', { name: '편집', exact: true }).click();
  };
  const title = page.getByLabel('사진 제목');
  await page.goto('/scan');
  await open(x.id);
  await title.fill(`${tag} 새 제목`);
  await title.press('Enter');
  await expect.poll(async () => (await getScene(request, x.id)).title).toBe(`${tag} 새 제목`);

  await open(y.id);
  await page.getByRole('button', { name: /빈 박스/ }).click();
  await page.getByLabel('연결할 피규어 찾기').fill(tag);
  await page.getByLabel('연결할 피규어 찾기').press('Enter');
  await expect.poll(async () => (await getFigure(request, f.id))?.box?.sceneId).toBe(y.id);

  await open(x.id);
  await expect(title).toHaveValue(`${tag} 새 제목`);
  await page.getByRole('button', { name: /다른 박스/ }).click();
  await stage(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await getScene(request, x.id)).boxes.find((b) => b.label === '다른 박스')?.x).toBe(501);
  expect((await getFigure(request, f.id))?.box?.sceneId).toBe(y.id);
});

const plain = (id: string, label: string, x = 100) => ({ id, x, y: 100, w: 200, h: 300, label, source: 'manual', confidence: null, figureId: null });

test('썸네일을 먼저 저장하고 연결해도 대표 사진이 되고, 지웠다가 되돌려도 썸네일이 남는다', async ({ page, request }) => {
  const tag = `먼저${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, status: 'owned' });
  const scene = await makeScene(request, tag);
  const id = `first-${scene.id}`;
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [plain(id, '아직')] });
  await page.goto(`/scan/${scene.id}?box=${id}`);
  await page.getByRole('button', { name: '썸네일로 저장' }).click();
  await expect(page.getByText('사진이 없는 피규어와 연결하면 대표 사진이 됩니다', { exact: false })).toBeVisible();
  const crop = (await getScene(request, scene.id)).boxes[0].crop;
  expect(crop).toBeTruthy();
  await page.getByLabel('연결할 피규어 찾기').fill(tag);
  await page.getByLabel('연결할 피규어 찾기').press('Enter');
  await expect.poll(async () => (await getFigure(request, f.id))?.image).toBe(crop);

  await stage(page).focus();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await getScene(request, scene.id)).boxes.length).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await getScene(request, scene.id)).boxes[0]).toMatchObject({ crop, figureId: f.id });
});

test('박스에서 등록하다 사진 올리기만 실패해도 연결이 남는다', async ({ page, request }) => {
  const tag = `실패${Date.now() % 100000}`;
  const scene = await makeScene(request, tag);
  const id = `fail-${scene.id}`;
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [plain(id, tag)] });
  await page.goto(`/scan/${scene.id}?box=${id}`);
  await page.getByRole('button', { name: '새 피규어로 등록' }).click();
  const sheet = page.locator('dialog');
  await sheet.locator('input[type=file]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('사진이 아님') });
  await sheet.getByLabel('제품명').fill(tag);
  await sheet.getByRole('button', { name: '추가', exact: true }).click();
  await expect(page.getByText('사진은 올리지 못했습니다', { exact: false })).toBeVisible();
  await sheet.getByRole('button', { name: '닫기' }).last().click();
  // 직접 고른 사진이 없으니 박스를 잘라 대표 사진으로 쓴다
  const linked = async () => (await getScene(request, scene.id)).boxes[0].figureId;
  const made = (await linked())!;
  expect(made).toBeTruthy();
  await expect.poll(async () => (await getFigure(request, made))?.image).toBeTruthy();
  await stage(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await getScene(request, scene.id)).boxes[0].x).toBe(101);
  expect(await linked()).toBe(made);
});

test('모두 저장하는 동안 지운 박스는 건너뛰고, 옮긴 박스는 새 자리로 자른다', async ({ page, request }) => {
  const scene = await makeScene(request, '모두 저장');
  const id = (n: number) => `all${n}-${scene.id}`;
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [1, 2, 3].map((n) => plain(id(n), `박스${n}`, n * 300)) });
  let go = () => {};
  const held = new Promise<void>((r) => (go = r));
  let started = () => {};
  const first = new Promise<void>((r) => (started = r));
  await page.route('**/api/boxes/*/crop', async (route) => {
    started();
    await held;
    await route.continue();
  });
  await page.goto(`/scan/${scene.id}?box=${id(2)}`);
  await page.getByRole('button', { name: '목록 보기' }).click();
  await page.getByRole('button', { name: '모든 박스를 썸네일로 저장' }).click();
  await first;
  await page.getByRole('button', { name: /박스2/ }).click();
  await page.getByRole('button', { name: '박스 삭제' }).click();
  await page.getByRole('button', { name: /박스3/ }).click();
  await stage(page).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  go();
  await expect(page.getByText('썸네일 2개를 저장했습니다')).toBeVisible();
  const left = (await getScene(request, scene.id)).boxes;
  expect(left.map((b) => [b.id, !!b.crop, b.y]).sort()).toEqual([[id(1), true, 100], [id(3), true, 130]]);
});

test.describe('손가락', () => {
  test.use({ hasTouch: true });
  test('두 손가락으로 벌리면 확대만 되고 박스는 그대로다', async ({ page, request }) => {
    const scene = await makeScene(request, '두 손가락');
    const id = `pinch-${scene.id}`;
    await request.put(`/api/scenes/${scene.id}/boxes`, { data: [{ ...plain(id, '큰 박스'), x: 300, y: 300, w: 700, h: 700 }] });
    await page.goto(`/scan/${scene.id}?box=${id}`);
    const before = await rect(outline(page));
    const [cx, cy] = [before.x + before.width / 2, before.y + before.height / 2];
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, xs: number[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: xs.map((x, i) => ({ x, y: cy, id: i })) });
    await touch('touchStart', [cx - 40]);
    await touch('touchStart', [cx - 40, cx + 40]);
    for (let d = 45; d <= 80; d += 5) await touch('touchMove', [cx - d, cx + d]);
    await touch('touchEnd', [cx - 80]);
    // 남은 손가락을 움직여도 끌리지 않는다
    await touch('touchMove', [cx - 120]);
    await touch('touchEnd', []);
    const after = await rect(outline(page));
    expect(Math.abs(after.width / before.width - 2)).toBeLessThan(0.1);
    expect(Math.abs(after.x + after.width / 2 - cx)).toBeLessThan(3);

    // 한 손가락으로는 전처럼 박스를 옮긴다
    await touch('touchStart', [cx]);
    for (let d = 5; d <= 30; d += 5) await touch('touchMove', [cx + d]);
    await touch('touchEnd', []);
    await expect.poll(async () => (await getScene(request, scene.id)).boxes[0].x).toBeGreaterThan(300);
    const stored = (await getScene(request, scene.id)).boxes[0];
    expect(Math.abs(stored.x - 300 - (30 * 700) / after.width)).toBeLessThan(2);
    expect(stored).toMatchObject({ y: 300, w: 700, h: 700 });
  });
});
