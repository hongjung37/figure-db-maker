import { expect, test, type Page } from '@playwright/test';
import type { FigureView } from '../src/lib/domain';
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

/** 선반의 피규어를 골라 화살표로 조금 옮긴다. 배치 전체가 다시 저장된다 */
async function nudge(page: Page, id: string) {
  await front(page, id).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
}

test('다른 진열장에서 가져온 것을 되돌리면 원래 자리로 돌아간다', async ({ page, request }) => {
  const tag = `이사${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, status: 'owned', height: 20, width: 10, depth: 10 });
  const [a, b] = [await makeCabinet(request, { name: `${tag}가`, width: 50, depth: 25, tiers: [30] }), await makeCabinet(request, { name: `${tag}나`, width: 50, depth: 25, tiers: [30] })];
  const home = { figureId: f.id, tierId: b.tiers[0].id, x: 30, z: 6 };
  await request.put(`/api/cabinets/${b.id}/placements`, { data: [home] });
  const where = async () => [(await getCabinet(request, a.id)).placements.length, (await getCabinet(request, b.id)).placements];
  await page.goto(`/planner?cabinet=${a.id}`);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  await tray(page, tag).focus();
  await page.keyboard.press('Enter');
  await expect(front(page, f.id)).toBeVisible();
  await expect.poll(where).toEqual([1, []]);

  await page.keyboard.press('Control+z');
  await expect(front(page, f.id)).toHaveCount(0);
  await expect.poll(where).toEqual([0, [home]]);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(where).toEqual([1, []]);
  // 내린 것을 두 번 되돌려도 원래 자리까지 간다
  await page.keyboard.press('Delete');
  await expect.poll(where).toEqual([0, []]);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(where).toEqual([0, [home]]);
  await page.getByRole('tab', { name: `${tag}나` }).click();
  await expect(front(page, f.id)).toBeVisible();
});

test('배치 화면에서 삭제한 것을 되돌리면 선반에도 돌아오고, 다음 저장에 지워지지 않는다', async ({ page, request }) => {
  const tag = `복귀${Date.now() % 100000}`;
  const [a, b] = [await makeFigure(request, { name: `${tag}가`, status: 'owned', height: 20, width: 10, depth: 10 }), await makeFigure(request, { name: `${tag}나`, status: 'owned', height: 20, width: 10, depth: 10 })];
  const cab = await makeCabinet(request, { name: tag, width: 60, depth: 25, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: [{ figureId: a.id, tierId: cab.tiers[0].id, x: 5, z: 5 }, { figureId: b.id, tierId: cab.tiers[0].id, x: 30, z: 5 }] });
  const ids = async () => (await getCabinet(request, cab.id)).placements.map((p) => p.figureId).sort();
  await page.goto(`/planner?cabinet=${cab.id}`);
  await front(page, a.id).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '열기', exact: true }).click();
  await page.locator('dialog footer').getByRole('button', { name: '삭제' }).click();
  await expect(front(page, a.id)).toHaveCount(0);
  expect(await ids()).toEqual([b.id]);
  // 되돌리기 전에 한 일도 함께 남는다
  await nudge(page, b.id);
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(front(page, a.id)).toBeVisible();
  await nudge(page, b.id);
  await expect.poll(async () => (await getCabinet(request, cab.id)).placements.find((p) => p.figureId === b.id)?.x).toBe(31);
  expect(await ids()).toEqual([a.id, b.id].sort());
});

test('정렬 알림의 되돌리기는 정렬만 되돌리고, 그 뒤에 옮기면 사라진다', async ({ page, request }) => {
  const tag = `정렬${Date.now() % 100000}`;
  const made: FigureView[] = [];
  for (const height of [10, 20, 28]) made.push(await makeFigure(request, { name: `${tag} ${height}`, status: 'owned', height, width: 10, depth: 10 }));
  const cab = await makeCabinet(request, { name: tag, width: 80, depth: 30, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: made.map((f, i) => ({ figureId: f.id, tierId: cab.tiers[0].id, x: 3 + i * 25, z: 10 })) });
  const xs = async () => {
    const now = (await getCabinet(request, cab.id)).placements;
    return made.map((f) => now.find((p) => p.figureId === f.id)?.x);
  };
  await page.goto(`/planner?cabinet=${cab.id}`);
  await expect(front(page, made[0].id)).toBeVisible();
  const sort = () => page.getByLabel('배치 요약').getByRole('button', { name: '키 순서' }).click();
  const undo = page.getByRole('button', { name: '되돌리기', exact: true });

  await sort();
  await expect.poll(xs).not.toEqual([3, 28, 53]);
  await undo.click();
  await expect.poll(xs).toEqual([3, 28, 53]);

  await sort();
  await expect(undo).toBeVisible();
  const at = await center(front(page, made[0].id));
  await page.mouse.click(at.x, at.y);
  await expect(undo).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(undo).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(xs).toEqual([3, 28, 53]);
});
