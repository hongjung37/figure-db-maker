import { expect, test } from '@playwright/test';
import { getFigure, makeFigure } from './helpers';

test('고르면 옆에 펼치고, 목록에서 계속 고르고, 거기서 고친다', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const tag = `패널${Date.now() % 100000}`;
  const a = await makeFigure(request, { name: `${tag}가`, character: `${tag}가`, series: tag, status: 'owned' });
  await makeFigure(request, { name: `${tag}나`, character: `${tag}나`, series: tag, status: 'owned' });
  await page.goto(`/collection?q=${encodeURIComponent(tag)}&sort=character:asc`);
  const main = page.getByRole('main');
  const panel = page.getByRole('complementary', { name: '고른 피규어' });
  const cover = (name: string) => main.getByRole('button').filter({ has: page.getByRole('img', { name, exact: true }) });
  // 사진이 없으면 그림 대신 이름을 적은 표지다
  await expect(cover(`${tag}가`).locator('img')).toHaveCount(0);
  await expect(cover(`${tag}가`).locator('.letters-name')).toBeVisible();
  await cover(`${tag}가`).click();
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(`${tag}가`);
  // 창이 아니라서 목록을 그대로 누를 수 있다
  await cover(`${tag}나`).click();
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(`${tag}나`);
  await expect(cover(`${tag}나`)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(`${tag}가`);

  await panel.getByRole('button', { name: '고치기' }).click();
  const sheet = page.locator('dialog[open]');
  await sheet.getByLabel('메모').fill('고침');
  await sheet.getByRole('button', { name: '저장', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(panel.getByText('고침')).toBeVisible();
  expect((await getFigure(request, a.id))?.note).toBe('고침');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  // 자리가 좁으면 창으로 열리고, 다른 화면으로 가면 접힌다
  await page.setViewportSize({ width: 390, height: 800 });
  await cover(`${tag}가`).click();
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(`${tag}가`);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('홈의 재킷 한 줄은 폭에 딱 맞고 버튼으로 끝까지 넘긴다', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const row = page.getByRole('region', { name: '최근에 들인 피규어' });
  const [before, after] = [row.getByRole('button', { name: '앞의 재킷 보기' }), row.getByRole('button', { name: '뒤의 재킷 보기' })];
  /** 오른쪽 끝에 걸쳐 잘린 재킷 수 */
  const cut = () => row.getByRole('list').evaluate((ul) => {
    const r = ul.getBoundingClientRect();
    return [...ul.children].map((c) => c.getBoundingClientRect()).filter((c) => c.left < r.right - 8 && c.right > r.right + 1).length;
  });
  await expect(before).toBeDisabled();
  expect(await cut()).toBe(0);
  await after.click();
  await expect(before).toBeEnabled();
  await expect(after).toBeDisabled();
  await expect.poll(cut).toBe(0);
});
