import { expect, test } from '@playwright/test';
import { drag, getCabinet, makeCabinet, makeFigure, rect, spilled } from './helpers';

for (const [width, height] of [[2560, 1440], [3840, 2160]] as const)
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    test('홈과 컬렉션, 통계가 화면 폭을 쓴다', async ({ page }) => {
      for (const p of ['/', '/collection', '/stats']) {
        await page.goto(p);
        await expect(page.locator('main h1')).toBeVisible();
        const main = await rect(page.locator('main'));
        expect(main.width / width, p).toBeGreaterThan(0.9);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(width);
        expect(await spilled(page), p).toEqual([]);
      }
    });

    test('배치에서 진열장 전체와 위에서 본 모습이 한 화면에 들어오고, 끌어 놓을 수 있다', async ({ page, request }) => {
      const name = `넓은 ${width}-${Date.now() % 100000}`;
      const f = await makeFigure(request, { name, status: 'owned', height: 20, width: 10, depth: 10 });
      const cab = await makeCabinet(request, { name, width: 80, depth: 30, tiers: [30, 30, 25] });
      await page.goto(`/planner?cabinet=${cab.id}`);
      const front = await rect(page.locator('[data-tier]').first());
      const last = await rect(page.locator('[data-tier]').last());
      const top = await rect(page.getByRole('region', { name: '위에서 본 모습' }));
      expect(front.width).toBeGreaterThan(900);
      expect(last.y + last.height).toBeLessThan(height);
      expect(top.x).toBeGreaterThan(front.x + front.width);
      expect(top.y + top.height).toBeLessThan(height);

      await page.getByLabel('놓을 피규어 찾기').fill(name);
      const card = await rect(page.getByRole('button', { name }).filter({ hasText: 'cm' }));
      await drag(page, { x: card.x + card.width / 2, y: card.y + 40 }, { x: front.x + front.width / 2, y: front.y + front.height * 0.7 });
      await expect.poll(async () => (await getCabinet(request, cab.id)).placements.length).toBe(1);
      const [p] = (await getCabinet(request, cab.id)).placements;
      expect(p).toMatchObject({ figureId: f.id, tierId: cab.tiers[0].id });
      expect(Math.abs(p.x - 35)).toBeLessThan(1.5);
    });
  });
