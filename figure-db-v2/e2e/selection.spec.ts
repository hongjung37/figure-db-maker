import { expect, test } from '@playwright/test';
import { getFigure, makeFigure } from './helpers';

test('필요 여부로 거르고, 표에서 고치고, 한꺼번에 바꿨다가 되돌린다', async ({ page, request }) => {
  const tag = `정리${Date.now() % 100000}`;
  const a = await makeFigure(request, { name: `${tag} 가`, selection: '불필요', price: 10000 });
  const b = await makeFigure(request, { name: `${tag} 나`, selection: '고민', price: 20000 });
  const c = await makeFigure(request, { name: `${tag} 다`, price: 30000 });
  const now = async () => Promise.all([a, b, c].map(async (f) => (await getFigure(request, f.id))?.selection));

  await page.goto(`/collection?q=${encodeURIComponent(tag)}`);
  await page.getByRole('button', { name: '표', exact: true }).click();
  const rows = page.locator('tbody tr');
  const chips = page.getByRole('group', { name: '필요 여부로 거르기' });
  await expect(chips.getByRole('button')).toHaveText(['필요 0', '고민 1', '불필요 1']);
  await chips.getByRole('button', { name: '불필요 1' }).click();
  await expect(rows).toHaveCount(1);
  await expect(page).toHaveURL(/selection=/);
  await expect(page.getByText('1개, 구매가 합 10,000원')).toBeVisible();
  await chips.getByRole('button', { name: '불필요 1' }).click();
  await expect(rows).toHaveCount(3);

  await rows.filter({ hasText: `${tag} 다` }).getByRole('button', { name: '필요 여부 고치기' }).click();
  await page.getByRole('combobox', { name: '필요 여부', exact: true }).selectOption('필요');
  await expect.poll(now).toEqual(['불필요', '고민', '필요']);

  await page.getByText('모두 선택').locator('..').click();
  await page.getByLabel('선택한 피규어의 필요 여부 바꾸기').selectOption('불필요');
  await expect(page.getByText('3개를 불필요로 바꿨습니다')).toBeVisible();
  expect(await now()).toEqual(['불필요', '불필요', '불필요']);
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect.poll(now).toEqual(['불필요', '고민', '필요']);
});

test('고치는 창에서 정하면 옆 패널에 나오고, 가져온 다른 말은 지우지 않는다', async ({ page, request }) => {
  const tag = `정리창${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, selection: '보류' });
  await page.goto(`/collection?q=${encodeURIComponent(tag)}`);
  await page.getByRole('main').getByRole('button', { name: tag }).click();
  const panel = page.getByRole('complementary', { name: '고른 피규어' });
  await expect(panel.getByText('보류', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: '고치기' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('메모').fill('다른 칸만 고친다');
  await sheet.getByRole('button', { name: '저장', exact: true }).click();
  await expect.poll(() => getFigure(request, f.id)).toMatchObject({ note: '다른 칸만 고친다', selection: '보류' });
  await panel.getByRole('button', { name: '고치기' }).click();
  await sheet.getByRole('group', { name: '필요 여부' }).getByRole('button', { name: '고민' }).click();
  await sheet.getByRole('button', { name: '저장', exact: true }).click();
  await expect(panel.getByText('고민', { exact: true })).toBeVisible();
  expect((await getFigure(request, f.id))?.selection).toBe('고민');
});
