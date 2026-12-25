import { expect, test } from '@playwright/test';
import { makeFigure } from './helpers';

// 다른 시험이 쓰지 않는 해를 써서 합계가 섞이지 않는다
test('해를 누르면 그해에 산 것과 쓴 돈만 보인다', async ({ page, request }) => {
  const tag = `통계${Date.now() % 100000}`;
  await makeFigure(request, { name: `${tag}가`, status: 'owned', series: `${tag}작품`, manufacturer: `${tag}회사`, price: 120000, purchaseDate: '2009-01-01' });
  await makeFigure(request, { name: `${tag}나`, status: 'sold', series: `${tag}작품`, price: 30000, purchaseDate: '2009-05-01' });
  await makeFigure(request, { name: `${tag}다`, status: 'owned', series: `${tag}다른`, price: 70000, purchaseDate: '2010-01-01' });
  await makeFigure(request, { name: `${tag}라`, status: 'owned', price: null, purchaseDate: '2010-01-01' });

  await page.goto('/');
  await page.getByRole('link', { name: '연도별로 보기' }).click();
  await expect(page).toHaveURL(/\/stats$/);
  const line = (y: string) => page.getByRole('row').filter({ has: page.getByRole('button', { name: y, exact: true }) });
  await expect(line('2009년').getByRole('cell')).toHaveText(['150,000원', '2개', '75,000원']);
  // 구매가를 적지 않은 것은 개수에는 들어가고 평균에서는 빠진다
  await expect(line('2010년').getByRole('cell')).toHaveText(['70,000원', '2개', '70,000원']);

  // 막대를 누르면 아래가 그해 것으로 바뀌고 표의 줄도 함께 골라진다
  const bar = page.getByRole('button', { name: '2009년, 150,000원' });
  await bar.click();
  await expect(page).toHaveURL(/year=2009/);
  await expect(page.getByRole('heading', { name: '2009년' })).toBeVisible();
  await expect(line('2009년').getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  const row = page.getByRole('region', { name: '비싼 것부터' });
  await expect(row.getByRole('button')).toHaveCount(2);
  await expect(row.getByRole('button').first()).toContainText('120,000원');
  await expect(page.getByRole('region', { name: '어디에 썼나' })).toContainText(`${tag}작품150,000원`);

  // 잣대를 바꿔도 고른 해는 그대로다
  await page.getByRole('button', { name: '산 개수' }).click();
  await expect(page.getByRole('button', { name: '2009년, 2개' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: '어디에 썼나' })).toContainText(`${tag}작품2개`);

  // 새로 고쳐도 고른 해가 남고, 표에서 다른 해로 옮겨 간다
  await page.reload();
  await expect(page.getByRole('heading', { name: '2009년' })).toBeVisible();
  await line('2010년').getByRole('button').click();
  await expect(page.getByText('2009년보다 80,000원 덜 썼습니다')).toBeVisible();

  // 재킷을 누르면 옆에 펼쳐진다
  await row.getByRole('button', { name: `${tag}다` }).first().click();
  await expect(page.getByRole('complementary')).toContainText(`${tag}다`);
  await page.getByRole('button', { name: '전체 기간 보기' }).click();
  await expect(page).toHaveURL(/\/stats$/);
  await expect(page.getByRole('heading', { name: '지금까지' })).toBeVisible();
});

test('낼 돈은 막대에 쌓고 표에도 적는다. 오지 않은 해는 앞 해와 견주지 않는다', async ({ page, request }) => {
  const r = await request.post('/api/figures', { data: { name: `통계예약${Date.now() % 100000}`, status: 'preorder', price: 300000, payments: [{ kind: 'deposit', amount: 100000, dueDate: null, paidDate: '2033-01-01' }, { kind: 'shipping', amount: 50000, dueDate: '2033-02-01', paidDate: null }, { kind: 'balance', amount: 200000, dueDate: '2034-03-01', paidDate: null }] } });
  expect(r.status()).toBe(201);
  await page.goto('/stats?year=2034');
  const bar = page.getByRole('button', { name: '2033년, 100,000원, 낼 돈 50,000원' });
  await expect(bar).toContainText('15만');
  await expect(page.getByRole('row').filter({ hasText: '2033년' })).toContainText('낼 돈 50,000원');
  await expect(page.getByText('쓴 돈이 없습니다. 낼 돈이 200,000원 있습니다.')).toBeVisible();
  await expect(page.getByText(/2033년보다/)).toHaveCount(0);
});

test('주소에 없는 해가 적혀 있으면 전체를 보여 준다', async ({ page, request }) => {
  await makeFigure(request, { name: `통계빈해${Date.now() % 100000}`, status: 'owned', price: 1000, purchaseDate: '2026-01-05' });
  await page.goto('/stats?year=1234');
  await expect(page.getByRole('heading', { name: '지금까지' })).toBeVisible();
});
