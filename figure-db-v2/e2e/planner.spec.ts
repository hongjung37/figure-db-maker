import { expect, test, type Page } from '@playwright/test';
import { center, drag, getCabinet, makeCabinet, makeFigure, rect } from './helpers';

const tray = (page: Page, name: string) => page.getByLabel('미배치 피규어').getByRole('button', { name });
const front = (page: Page, id: string) => page.locator(`[data-tier] [data-figure="${id}"]`);
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: /^저장됨$/ })).toBeVisible();

test('피규어를 선반에 끌어다 놓고, 겹치면 알려 주고, 되돌린다', async ({ page, request }) => {
  const tag = `끌기${Date.now() % 100000}`;
  const a = await makeFigure(request, { name: `${tag}가`, status: 'owned', height: 20, width: 12, depth: 12 });
  const b = await makeFigure(request, { name: `${tag}나`, status: 'owned', height: 18, width: 12, depth: 12 });
  const cab = await makeCabinet(request, { name: tag, width: 60, depth: 30, tiers: [30, 30] });
  await page.goto(`/planner?cabinet=${cab.id}`);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  const tier = await rect(page.locator(`[data-tier="${cab.tiers[0].id}"]`));
  const spot = (cm: number) => ({ x: tier.x + (tier.width * cm) / 60, y: tier.y + tier.height * 0.7 });

  await drag(page, await center(tray(page, a.name)), spot(15));
  await expect(front(page, a.id)).toBeVisible();
  await expect(page.getByText('모두 잘 들어갑니다')).toBeVisible();
  await saved(page);
  let placed = (await getCabinet(request, cab.id)).placements;
  expect(placed).toHaveLength(1);
  expect(placed[0].tierId).toBe(cab.tiers[0].id);
  expect(Math.abs(placed[0].x - 9)).toBeLessThan(1.5);

  // 3cm보다 깊게 겹친 자리는 옆으로 붙이지 않고 그대로 두고 경고한다
  await drag(page, await center(tray(page, b.name)), spot(17));
  await expect(page.getByText('2개가 맞지 않습니다')).toBeVisible();
  await expect(front(page, a.id).getByText('겹침')).toBeVisible();
  await expect(front(page, b.id).getByText('겹침')).toBeVisible();
  await expect(page.getByLabel('배치 요약').getByText(`${a.name}와 겹침`)).toBeVisible();
  await saved(page);
  expect((await getCabinet(request, cab.id)).placements).toHaveLength(2);

  // 빈 층으로 옮기면 경고가 사라진다
  const lower = await rect(page.locator(`[data-tier="${cab.tiers[1].id}"]`));
  const grab = await rect(front(page, b.id));
  await drag(page, { x: grab.x + grab.width * 0.9, y: grab.y + grab.height * 0.6 }, { x: lower.x + lower.width * 0.6, y: lower.y + lower.height * 0.7 });
  await expect(page.getByText('모두 잘 들어갑니다')).toBeVisible();

  await page.keyboard.press('Control+z');
  await expect(page.getByText('2개가 맞지 않습니다')).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(front(page, b.id)).toHaveCount(0);
  await saved(page);
  placed = (await getCabinet(request, cab.id)).placements;
  expect(placed.map((p) => p.figureId)).toEqual([a.id]);
});

test('선반 밖으로 끌면 내려가고, 층보다 크면 높이 초과를 알린다', async ({ page, request }) => {
  const tag = `높이${Date.now() % 100000}`;
  const tall = await makeFigure(request, { name: tag, status: 'owned', height: 25, width: 10, depth: 10 });
  const cab = await makeCabinet(request, { name: tag, width: 50, depth: 25, tiers: [20] });
  await page.goto(`/planner?cabinet=${cab.id}`);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  const tier = await rect(page.locator(`[data-tier="${cab.tiers[0].id}"]`));
  await drag(page, await center(tray(page, tag)), { x: tier.x + tier.width / 2, y: tier.y + tier.height * 0.8 });
  await expect(front(page, tall.id).getByText('높이 5cm 초과')).toBeVisible();
  await drag(page, await center(front(page, tall.id)), await center(page.getByLabel('놓을 피규어 찾기')));
  await expect(front(page, tall.id)).toHaveCount(0);
  await expect(tray(page, tag)).toBeVisible();
  await saved(page);
  expect((await getCabinet(request, cab.id)).placements).toHaveLength(0);
});

test('아주 빠르게 끌어도 손을 뗀 자리에 놓인다', async ({ page, request }) => {
  const tag = `빠름${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, status: 'owned', height: 15, width: 10, depth: 10 });
  const cab = await makeCabinet(request, { name: tag, width: 50, depth: 25, tiers: [25] });
  await page.goto(`/planner?cabinet=${cab.id}`);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  const tier = await rect(page.locator(`[data-tier="${cab.tiers[0].id}"]`));
  const to = { x: tier.x + tier.width * 0.8, y: tier.y + tier.height * 0.7 };
  await tray(page, tag).evaluate(async (el, [a, b]) => {
    const fire = (type: string, p: { x: number; y: number }) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, clientX: p.x, clientY: p.y }));
    fire('pointerdown', a);
    await new Promise((r) => setTimeout(r));
    fire('pointermove', b);
    fire('pointerup', b);
  }, [await center(tray(page, tag)), to]);
  await expect(front(page, f.id)).toBeVisible();
  await saved(page);
  expect(Math.abs((await getCabinet(request, cab.id)).placements[0].x - 35)).toBeLessThan(1.5);
});
