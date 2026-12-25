import { expect, test } from '@playwright/test';
import { getCabinet, makeCabinet, makeFigure, spilled } from './helpers';

const PAGES = ['/', '/collection', '/stats', '/scan', '/planner', '/share', '/transfer?tab=export', '/transfer?tab=import', '/transfer?tab=backup', '/transfer?tab=connect', '/transfer?tab=sample'];

for (const theme of ['light', 'dark'] as const)
  test(`390px에서 옆으로 넘치지 않는다 (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    for (const p of PAGES) {
      await page.goto(p);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      expect(await page.locator('html').getAttribute('data-theme')).toBe(theme);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(390);
      expect(await spilled(page), p).toEqual([]);
    }
  });

test('손가락으로 톡 치면 빈자리에 놓인다', async ({ page, request }) => {
  const tag = `터치${Date.now() % 100000}`;
  await makeFigure(request, { name: tag, status: 'owned', height: 15, width: 10, depth: 10 });
  const cab = await makeCabinet(request, { name: tag, width: 50, depth: 25, tiers: [25] });
  await page.goto(`/planner?cabinet=${cab.id}`);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  await page.getByLabel('미배치 피규어').getByRole('button', { name: tag }).tap();
  await expect.poll(async () => (await getCabinet(request, cab.id)).placements.length).toBe(1);
});
