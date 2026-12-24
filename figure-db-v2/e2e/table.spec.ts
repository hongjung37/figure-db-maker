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

test('거르거나 정렬한 뒤의 Shift+클릭은 지금 보이는 순서로 고른다', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const tag = `범위${Date.now() % 100000}`;
  for (let i = 0; i < 5; i++) await makeFigure(request, { name: `${tag} ${i}`, character: `${tag}${i}`, series: i < 2 ? `${tag}갑` : `${tag}을`, price: (5 - i) * 1000 });
  await page.goto(`/collection?q=${encodeURIComponent(tag)}&sort=character:asc`);
  await page.getByRole('button', { name: '표', exact: true }).click();
  const row = (i: number) => page.locator('tbody tr').filter({ hasText: `${tag} ${i}` }).getByText(`${tag}${i} 선택`).locator('..');
  const checked = () => page.locator('tbody input:checked').count();
  await expect(page.locator('tbody tr')).toHaveCount(5);

  // 기준으로 삼은 행이 걸러져 안 보이면 누른 행만 고른다
  await row(4).click();
  await page.getByLabel('컬렉션에서 찾기').fill(`${tag}갑`);
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await row(0).click({ modifiers: ['Shift'] });
  expect(await checked()).toBe(1);
  await page.getByLabel('컬렉션에서 찾기').fill(tag);
  await expect(page.locator('tbody tr')).toHaveCount(5);
  await page.getByRole('button', { name: '선택 해제' }).click();

  // 순서를 뒤집어도 기준은 누른 피규어다
  await row(1).click();
  await page.getByRole('columnheader', { name: '캐릭터' }).getByRole('button').click();
  await expect(page.locator('tbody tr').first()).toContainText(`${tag} 4`);
  await row(3).click({ modifiers: ['Shift'] });
  expect(await checked()).toBe(3);
  for (const i of [1, 2, 3]) await expect(page.locator('tbody tr').filter({ hasText: `${tag} ${i}` }).locator('input')).toBeChecked();
  expect(errors).toEqual([]);
});

test('의도한 중복을 하나만 되돌리면 다른 표시는 그대로다', async ({ page, request }) => {
  const tag = `${Date.now() % 100000}`;
  const [one, two] = [`겹침갑${tag}`, `별개을${tag}`];
  for (const name of [one, one, two, two]) await makeFigure(request, { name, status: 'owned' });
  await page.goto('/collection?dup=1');
  const group = (name: string) => page.getByRole('main').getByRole('listitem').filter({ hasText: name });
  const mark = (name: string) => group(name).getByRole('button', { name: '일부러 여러 개 샀어요' }).click();
  await mark(one);
  await expect(group(one)).toHaveCount(0);
  await mark(two);
  await expect(group(two)).toHaveCount(0);
  await page.getByRole('button', { name: '되돌리기', exact: true }).first().click();
  await expect(group(one)).toHaveCount(1);
  await expect(group(two)).toHaveCount(0);
});
