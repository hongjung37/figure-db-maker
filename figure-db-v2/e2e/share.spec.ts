import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import sharp from 'sharp';

test('쇼케이스 카드를 PNG로 내려받는다', async ({ page }) => {
  await page.goto('/share');
  await page.getByLabel('제목', { exact: true }).fill('한글 제목 시험');
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PNG 받기' }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toMatch(/^figure-db-showcase-\d{4}-\d{2}-\d{2}\.png$/);
  await expect(page.getByText('PNG로 내려받았습니다')).toBeVisible();
  const png = fs.readFileSync(await file.path());
  const meta = await sharp(png).metadata();
  expect([meta.format, meta.width, meta.height]).toEqual(['png', 2160, 2700]);

  // 제목 자리에 글자가, 진열장 자리에 피규어가 실제로 그려졌는지 색의 흩어짐으로 본다
  const spread = async (left: number, top: number, width: number, height: number) => Math.max(...(await sharp(png).extract({ left, top, width, height }).stats()).channels.map((c) => c.stdev));
  expect(await spread(120, 130, 700, 120)).toBeGreaterThan(20);
  expect(await spread(200, 700, 1700, 1200)).toBeGreaterThan(20);
});
