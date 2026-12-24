import { expect, test, type Page } from '@playwright/test';
import { getFigure, makeCabinet, makeFigure, makeScene } from './helpers';

const sheet = (page: Page) => page.locator('dialog[open]');
async function openSheet(page: Page, tag: string) {
  await page.goto(`/collection?q=${encodeURIComponent(tag)}`);
  await page.getByRole('button', { name: '표', exact: true }).click();
  await page.getByRole('button', { name: `${tag} 열기` }).click();
}

test('쓰던 내용이 있으면 단축키나 링크로 나가기 전에 묻는다', async ({ page, request }) => {
  const tag = `시트${Date.now() % 100000}`;
  const f = await makeFigure(request, { name: tag, character: tag, status: 'owned' });
  const cab = await makeCabinet(request, { name: tag, width: 40, depth: 30, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: [{ figureId: f.id, tierId: cab.tiers[0].id, x: 3, z: 4 }] });
  const scene = await makeScene(request, tag);
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [{ id: `sh-${scene.id}`, x: 100, y: 100, w: 200, h: 300, label: tag, source: 'manual', confidence: null, figureId: f.id }] });
  await openSheet(page, tag);
  const memo = sheet(page).getByLabel('메모');
  await memo.fill('쓰던 메모');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('combobox', { name: '피규어, 화면, 할 일 찾기' })).toHaveCount(0);

  for (const name of [`${tag} 1층`, `${tag}에서 보기`]) {
    await sheet(page).getByRole('link', { name }).click();
    await expect(sheet(page).getByText('저장하지 않은 내용이 있습니다')).toBeVisible();
    await sheet(page).getByRole('button', { name: '계속 쓰기' }).click();
    await expect(memo).toHaveValue('쓰던 메모');
  }
  await sheet(page).getByRole('link', { name: `${tag} 1층` }).click();
  await sheet(page).getByRole('button', { name: '버리고 이동' }).click();
  await expect(page).toHaveURL(new RegExp(`/planner\\?cabinet=${cab.id}`));
  await expect(sheet(page)).toHaveCount(0);
  expect((await getFigure(request, f.id))?.note).toBe('');

  // 고친 것이 없으면 묻지 않고 간다
  await openSheet(page, tag);
  await sheet(page).getByRole('link', { name: `${tag}에서 보기` }).click();
  await expect(page).toHaveURL(new RegExp(`/scan/${scene.id}`));
  await expect(sheet(page)).toHaveCount(0);
});

test('배송비를 더하거나 메모를 고쳐도 구매 내역이 사라지지 않는다', async ({ page, request }) => {
  const tag = `결제${Date.now() % 100000}`;
  const own = await makeFigure(request, { name: `${tag}가`, character: `${tag}가`, status: 'owned', price: 219000, purchaseDate: '2026-01-05' });
  const pre = await (await request.post('/api/figures', { data: { name: `${tag}나`, character: `${tag}나`, status: 'preorder', payments: [{ kind: 'full', amount: 50000, dueDate: '2026-12-01', paidDate: null }] } })).json();
  const pays = async (id: string) => (await getFigure(request, id))?.payments.map((p) => [p.kind, p.amount, p.dueDate, p.paidDate]);

  await openSheet(page, `${tag}가`);
  await expect(sheet(page).getByLabel('결제 1 종류')).toHaveCount(0);
  await sheet(page).getByRole('button', { name: '내역 추가' }).click();
  await sheet(page).getByLabel('결제 1 종류').selectOption('shipping');
  await sheet(page).getByLabel('결제 1 금액').fill('3000');
  await sheet(page).getByRole('button', { name: '저장', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await pays(own.id)).toEqual([['full', 219000, null, '2026-01-05'], ['shipping', 3000, null, null]]);

  await openSheet(page, `${tag}나`);
  await expect(sheet(page).getByLabel('결제 1 금액')).toHaveValue('50,000');
  await sheet(page).getByLabel('메모').fill('고침');
  await sheet(page).getByRole('button', { name: '저장', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(await pays(pre.id)).toEqual([['full', 50000, '2026-12-01', null]]);
});
