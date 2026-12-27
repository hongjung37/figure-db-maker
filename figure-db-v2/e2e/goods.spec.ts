import { expect, test } from '@playwright/test';
import { getFigure, makeCabinet, makeFigure, spilled } from './helpers';

test('굿즈는 굿즈 탭에만 종류별로 나온다', async ({ page, request }) => {
  const tag = `굿즈${Date.now() % 100000}`;
  await makeFigure(request, { name: `${tag} 피규어`, status: 'owned' });
  await makeFigure(request, { name: `${tag} 만화`, category: 'goods', subtype: '책', quantity: 19, price: 110000, status: 'owned' });
  await makeFigure(request, { name: `${tag} 곰`, character: '곰', category: 'goods', subtype: '키링', price: 6000, status: 'owned' });
  await makeFigure(request, { name: `${tag} 별`, character: '별', category: 'goods', subtype: '키링', price: 5000, status: 'sold' });

  await page.goto(`/collection?q=${encodeURIComponent(tag)}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: `${tag} 피규어` })).toBeVisible();
  await expect(main.getByText(`${tag} 만화`)).toHaveCount(0);

  // 탭을 바꿔도 찾던 말은 남고, 주소로 다시 열 수 있다
  await main.getByRole('group', { name: '무엇을 볼지' }).getByRole('button', { name: /^굿즈/ }).click();
  await expect(page).toHaveURL(/tab=goods/);
  await expect(main.getByText('3줄에 21개, 구매가 합 121,000원')).toBeVisible();
  await expect(main.getByText(`${tag} 피규어`)).toHaveCount(0);
  await expect(main.getByRole('rowheader')).toHaveText([/^키링2개, 11,000원$/, /^책1줄에 19개, 110,000원$/]);
  await page.reload();
  await expect(main.getByRole('rowheader')).toHaveCount(2);

  // 종류로 거르고, 순서를 고르면 묶음 줄이 사라진다
  await main.getByRole('group', { name: '종류로 거르기' }).getByRole('button', { name: /^키링/ }).click();
  await expect(main.getByRole('rowheader')).toHaveCount(1);
  await expect(main.getByText(`${tag} 만화`)).toHaveCount(0);
  await main.getByRole('columnheader', { name: '구매가' }).getByRole('button').click();
  await expect(main.getByRole('rowheader')).toHaveCount(0);
  await expect(main.locator('tbody tr').first()).toContainText(`${tag} 별`);
});

test('굿즈를 더하고 표에서 수량을 고친다', async ({ page, request }) => {
  const tag = `굿즈추가${Date.now() % 100000}`;
  await page.goto('/collection?tab=goods');
  await page.getByRole('button', { name: '굿즈 추가' }).first().click();
  const sheet = page.getByRole('dialog', { name: '굿즈 추가' });
  await expect(sheet.getByLabel('스케일')).toHaveCount(0);
  await sheet.getByLabel('이름', { exact: true }).fill(tag);
  await sheet.getByLabel('종류').fill('캔뱃지');
  await sheet.getByLabel('수량').fill('8');
  await sheet.getByLabel('구매가').fill('30000');
  await sheet.getByRole('button', { name: '추가', exact: true }).click();
  await expect(page.getByText(`${tag} 추가됨`)).toBeVisible();

  await page.getByLabel('컬렉션에서 찾기').fill(tag);
  const row = page.locator('tbody tr').filter({ hasText: tag });
  await expect(row).toContainText('8개');
  await row.getByRole('button', { name: '수량 고치기' }).click();
  await page.getByRole('textbox', { name: '수량' }).fill('0');
  await page.keyboard.press('Enter');
  await expect(page.getByText('1개 이상이어야 합니다')).toBeVisible();
  await page.getByRole('textbox', { name: '수량' }).fill('9개');
  await page.keyboard.press('Enter');
  await expect(row).toContainText('9개');
  const [f] = ((await (await request.get('/api/figures')).json()) as { id: string; name: string }[]).filter((x) => x.name === tag);
  await expect.poll(() => getFigure(request, f.id)).toMatchObject({ category: 'goods', subtype: '캔뱃지', quantity: 9, price: 30000 });
});

test('통계를 피규어와 굿즈로 나눠 본다', async ({ page, request }) => {
  const tag = `굿즈통계${Date.now() % 100000}`;
  // 다른 시험이 쓰지 않는 해
  await makeFigure(request, { name: `${tag}가`, status: 'owned', price: 100000, purchaseDate: '2007-01-01' });
  await makeFigure(request, { name: `${tag}나`, status: 'owned', category: 'goods', subtype: `${tag}종류`, quantity: 4, price: 20000, purchaseDate: '2007-01-01' });
  await page.goto('/stats?year=2007');
  const cells = page.getByRole('row').filter({ has: page.getByRole('button', { name: '2007년', exact: true }) }).getByRole('cell');
  await expect(cells).toHaveText(['120,000원', '5개', '24,000원']);
  const kinds = page.getByRole('group', { name: '무엇을 셀지' });
  await kinds.getByRole('button', { name: '굿즈' }).click();
  await expect(page).toHaveURL(/year=2007&kind=goods/);
  await expect(cells).toHaveText(['20,000원', '4개', '5,000원']);
  await expect(page.getByRole('region', { name: '어디에 썼나' })).toContainText(`${tag}종류20,000원`);
  await kinds.getByRole('button', { name: '피규어' }).click();
  await expect(cells).toHaveText(['100,000원', '1개', '100,000원']);
});

test('배치에서 굿즈는 찾았을 때만 놓을 것에 나온다', async ({ page, request }) => {
  const tag = `굿즈배치${Date.now() % 100000}`;
  await makeFigure(request, { name: `${tag} 스탠드`, status: 'owned', category: 'goods', subtype: '아크릴' });
  const cab = await makeCabinet(request, { name: tag, width: 50, depth: 25, tiers: [25] });
  await page.goto(`/planner?cabinet=${cab.id}`);
  const tray = page.getByLabel('미배치 피규어');
  await expect(page.getByLabel('놓을 피규어 찾기')).toBeVisible();
  await expect(tray.getByRole('button', { name: `${tag} 스탠드` })).toHaveCount(0);
  await page.getByLabel('놓을 피규어 찾기').fill(tag);
  await expect(tray.getByRole('button', { name: `${tag} 스탠드` })).toBeVisible();
});

for (const width of [360, 390])
  test(`${width}px에서 굿즈 탭이 옆으로 넘치지 않는다`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 780 });
    await makeFigure(request, { name: '마왕성에서 잘자요 (6~24) (19권)', status: 'owned', category: 'goods', subtype: '책', quantity: 19, series: '마왕성에서 잘자요' });
    await makeFigure(request, { name: '좁은 화면 키링', status: 'owned', category: 'goods', subtype: '키링' });
    for (const p of ['/collection?tab=goods', '/collection?tab=goods&series=마왕성에서 잘자요', '/stats?kind=goods']) {
      await page.goto(p);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(width);
      expect(await spilled(page), p).toEqual([]);
    }
  });
