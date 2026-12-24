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
