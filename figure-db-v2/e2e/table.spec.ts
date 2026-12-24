import { expect, test, type Page } from '@playwright/test';
import { getCabinet, getFigure, makeCabinet, makeFigure } from './helpers';

async function openTable(page: Page, q: string) {
  await page.goto(`/collection?q=${encodeURIComponent(q)}`);
  await page.getByRole('button', { name: '표', exact: true }).click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  return page.locator('tbody tr').first();
}

test('표에서 칸을 눌러 바로 고친다', async ({ page, request }) => {
  const tag = `표편집${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, price: 10000, purchaseDate: '2026-01-05' });
  const row = await openTable(page, tag);

  await row.getByRole('button', { name: '구매가 고치기' }).click();
  await page.getByRole('textbox', { name: '구매가' }).fill('12.5만');
  await page.keyboard.press('Enter');
  await expect(row.getByText('125,000원')).toBeVisible();
  await expect.poll(async () => (await getFigure(request, f.id))?.price).toBe(125000);
  // 구매 내역의 금액도 함께 바뀐다
  expect((await getFigure(request, f.id))?.payments).toMatchObject([{ kind: 'full', amount: 125000 }]);

  // Tab은 저장하고 다음 칸으로 간다
  await row.getByRole('button', { name: '작품 고치기' }).click();
  await page.getByRole('combobox', { name: '작품' }).fill('유리정원');
  await page.keyboard.press('Tab');
  const maker = page.getByRole('combobox', { name: '제조사' });
  await expect(maker).toBeFocused();
  await maker.fill('취소할 값');
  await page.keyboard.press('Escape');
  await expect(row.getByText('유리정원')).toBeVisible();
  await expect(row.getByText('취소할 값')).toHaveCount(0);

  // 고르는 칸은 고르자마자 저장된다
  await row.getByRole('button', { name: '상태 고치기' }).click();
  await page.getByRole('combobox', { name: '상태' }).selectOption('wish');
  await expect(row.getByText('위시')).toBeVisible();
  await expect.poll(async () => getFigure(request, f.id)).toMatchObject({ series: '유리정원', manufacturer: '', status: 'wish' });
});

test('잘못된 값은 저장하지 않고 이유를 알린다', async ({ page, request }) => {
  const tag = `잘못${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, height: 20 });
  const row = await openTable(page, tag);
  await row.getByRole('button', { name: '높이 고치기' }).click();
  await page.getByRole('textbox', { name: '높이' }).fill('9999');
  await page.keyboard.press('Enter');
  await expect(page.getByText('500cm 이하로 입력하세요')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row.getByText('20cm')).toBeVisible();
  expect((await getFigure(request, f.id))?.height).toBe(20);
});

test('삭제하고 되돌리면 결제와 배치까지 돌아온다', async ({ page, request }) => {
  const tag = `삭제${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, price: 30000, purchaseDate: '2026-02-01', status: 'owned' });
  const cab = await makeCabinet(request, { name: tag, width: 40, depth: 30, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: [{ figureId: f.id, tierId: cab.tiers[0].id, x: 3, z: 4 }] });
  const before = await getFigure(request, f.id);
  const row = await openTable(page, tag);

  await row.getByText(`${tag} 선택`).locator('..').click();
  await page.getByRole('button', { name: '삭제', exact: true }).click();
  await expect(page.getByText(`${tag} 삭제됨`)).toBeVisible();
  expect(await getFigure(request, f.id)).toBeNull();
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(page.getByText('되돌렸습니다')).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  expect(await getFigure(request, f.id)).toEqual(before);
  expect((await getCabinet(request, cab.id)).placements).toHaveLength(1);
});

test('상태를 한꺼번에 바꿨다가 되돌리면 배치도 돌아온다', async ({ page, request }) => {
  const tag = `일괄${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, status: 'owned' });
  const cab = await makeCabinet(request, { name: tag, width: 40, depth: 30, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: [{ figureId: f.id, tierId: cab.tiers[0].id, x: 3, z: 4 }] });
  const row = await openTable(page, tag);
  await row.getByText(`${tag} 선택`).locator('..').click();
  await page.getByLabel('선택한 피규어의 상태 바꾸기').selectOption('sold');
  await expect(page.getByText(/^1개를 .+ 바꿨습니다$/)).toBeVisible();
  expect(await getFigure(request, f.id)).toMatchObject({ status: 'sold', placement: null });
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect.poll(() => getFigure(request, f.id)).toMatchObject({ status: 'owned', placement: { cabinetId: cab.id, x: 3, z: 4 } });
});
