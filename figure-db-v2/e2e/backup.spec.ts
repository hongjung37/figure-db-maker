import fs from 'node:fs';
import { buffer } from 'node:stream/consumers';
import { expect, test } from '@playwright/test';
import yazl from 'yazl';
import type { Cabinet } from '../src/lib/domain';
import { getCabinet, getFigure, makeCabinet, makeFigure } from './helpers';

// 복원은 DB 전체를 바꾸므로, 다른 시험이 모두 끝난 뒤 혼자 돈다 (playwright.config.ts의 backup)
test('백업을 받아 확인하고 복원한 뒤, 직전 상태로도 되돌린다', async ({ page, request }) => {
  const kept = await makeFigure(request, { name: '백업에 든 것', status: 'owned', height: 20, width: 10, depth: 10 });
  const cab = await makeCabinet(request, { name: '백업장', width: 60, depth: 30, tiers: [30] });
  await request.put(`/api/cabinets/${cab.id}/placements`, { data: [{ figureId: kept.id, tierId: cab.tiers[0].id, x: 5, z: 5 }] });
  expect((await getFigure(request, kept.id))?.placement).toMatchObject({ x: 5, z: 5 });

  await page.goto('/transfer?tab=backup');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: '백업 받기' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^figure-db-backup-\d{4}-\d\d-\d\d\.zip$/);
  const zip = await download.path();

  await request.post('/api/figures/bulk', { data: { ids: [kept.id], delete: true } });
  const later = await makeFigure(request, { name: '백업 뒤에 산 것' });

  await page.getByLabel('백업 zip', { exact: true }).setInputFiles(zip);
  await expect(page.getByRole('heading', { name: '복원하면 이렇게 바뀝니다' })).toBeVisible();
  await expect(page.getByText('백업에 없는 피규어 1개가 사라집니다')).toBeVisible();
  const figures = page.locator('[data-group=figures]');
  await expect(figures).toContainText('사라짐 1개백업 뒤에 산 것');
  await expect(figures).toContainText('생김 1개백업에 든 것');
  await expect(page.locator('[data-group=cabinets]')).toContainText('백업장 (배치)');
  // 보기만 했을 때는 그대로다
  expect(await getFigure(request, later.id)).not.toBeNull();
  expect(await getFigure(request, kept.id)).toBeNull();

  // 확인하는 사이 데이터가 바뀌면 멈추고 새로 견준다
  const sneaked = await makeFigure(request, { name: '그 사이 추가한 것' });
  await page.getByRole('button', { name: '이대로 복원' }).click();
  await expect(page.getByText('확인하는 동안 데이터가 바뀌었습니다', { exact: false })).toBeVisible();
  await expect(figures).toContainText('그 사이 추가한 것');
  expect(await getFigure(request, sneaked.id)).not.toBeNull();

  await page.getByRole('button', { name: '이대로 복원' }).click();
  await expect(page.getByText('복원했습니다.', { exact: false })).toBeVisible();
  expect((await getFigure(request, kept.id))?.placement).toMatchObject({ tierId: cab.tiers[0].id, x: 5, z: 5 });
  expect(await getFigure(request, later.id)).toBeNull();

  await page.getByRole('button', { name: '이때로 되돌리기' }).first().click();
  await expect(figures).toContainText('백업 뒤에 산 것');
  await page.getByRole('button', { name: '이대로 복원' }).click();
  await expect(page.getByRole('button', { name: '이때로 되돌리기' })).toHaveCount(2);
  expect(await getFigure(request, later.id)).not.toBeNull();
  expect(await getFigure(request, kept.id)).toBeNull();
});

test('배치를 바꾼 화면에서 복원해도, 복원한 배치가 다음 저장에 지워지지 않는다', async ({ page, request }) => {
  // 메뉴로 들어가면 처음 열리는 진열장이어야, 복원하기 전에 읽어 둔 목록으로 화면이 열리는 경우를 본다
  const cab = ((await (await request.get('/api/cabinets')).json()) as Cabinet[])[0];
  const before = cab.placements.map((p) => p.figureId).sort();
  const [a, b] = before;
  const zip = await (await request.get('/api/backup/file')).body();
  const shelf = (id: string) => page.locator(`[data-tier] [data-figure="${id}"]`);
  const now = async () => (await getCabinet(request, cab.id)).placements;
  // 새로고침 없이 화면 안에서만 오간다
  const go = (name: string) => page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name }).click();
  await page.goto(`/planner?cabinet=${cab.id}`);
  await shelf(a).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await now()).length).toBe(before.length - 1);
  await go('데이터');
  await page.getByRole('button', { name: '백업', exact: true }).click();
  await page.getByLabel('백업 zip', { exact: true }).setInputFiles({ name: 'b.zip', mimeType: 'application/zip', buffer: zip });
  await page.getByRole('button', { name: '이대로 복원' }).click();
  await expect(page.getByText('복원했습니다.', { exact: false })).toBeVisible();
  await go('배치');
  await expect(shelf(a)).toBeVisible();
  const x = (await now()).find((p) => p.figureId === b)!.x;
  await shelf(b).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await now()).find((p) => p.figureId === b)!.x).not.toBe(x);
  expect((await now()).map((p) => p.figureId).sort()).toEqual(before);
});

test('깨진 파일은 이유를 알리고 아무것도 바꾸지 않는다', async ({ page, request }) => {
  const before = await (await request.get('/api/figures')).json();
  await page.goto('/transfer?tab=backup');
  const whole = await (await request.get('/api/backup/file')).body();
  await page.getByLabel('백업 zip', { exact: true }).setInputFiles({ name: '잘림.zip', mimeType: 'application/zip', buffer: whole.subarray(0, whole.length - 300) });
  await expect(page.getByText('받다가 끊긴 파일이거나 zip이 아닙니다', { exact: false })).toBeVisible();
  expect(await (await request.get('/api/figures')).json()).toEqual(before);
});

test('큰 백업도 잘리지 않고, 다른 사이트의 요청은 막는다', async ({ request }) => {
  const doc = { app: 'figure-db', kind: 'backup', version: 1, createdAt: new Date().toISOString(), files: [], missing: [], tables: { figures: [], payments: [], cabinets: [], tiers: [], placements: [], scenes: [], boxes: [], shares: [], settings: null } };
  const z = new yazl.ZipFile();
  // proxy.ts를 지나면 30MB에서 잘려 zip을 읽지 못한다
  z.addBuffer(Buffer.alloc(40 * 1024 * 1024, 7), 'padding.bin', { compress: false });
  z.addBuffer(Buffer.from(JSON.stringify(doc)), 'backup.json');
  z.end();
  const data = await buffer(z.outputStream);
  const ok = await request.post('/api/backup/inspect', { data, headers: { 'Content-Type': 'application/zip' } });
  expect(ok.status()).toBe(200);
  const { token } = await ok.json();
  expect((await request.delete(`/api/backup/restore/${token}`)).status()).toBe(200);
  expect(fs.readdirSync('node_modules/.tmp-e2e/restore-tmp')).toEqual([]);
  const foreign = { Origin: 'https://evil.example' };
  expect((await request.post('/api/backup/inspect', { data: 'x', headers: foreign })).status()).toBe(403);
  expect((await request.post(`/api/backup/restore/${token}`, { data: {}, headers: foreign })).status()).toBe(403);
});
