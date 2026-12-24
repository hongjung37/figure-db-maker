import { expect, test, type APIRequestContext } from '@playwright/test';
import type { FigureView } from '../src/lib/domain';
import { startFakeV1 } from '../tests/fake-v1';
import { getFigure, getScene, makeScene } from './helpers';

// 연동 설정은 서버에 하나뿐이라 이 파일에서만, 차례로 바꾼다
test.describe.configure({ mode: 'serial' });
const reset = async ({ request }: { request: APIRequestContext }) => {
  await request.put('/api/settings', { data: { vision: '', matting: '', identify: '' } });
};
test.beforeEach(reset);
test.afterAll(reset);

const DINO = /^Grounding DINO/;

test('v1이 꺼져 있으면 이유를 알려 주고 로컬로 찾는다', async ({ page, request }) => {
  await page.goto('/transfer?tab=connect');
  await expect(page.getByRole('radio', { name: /^로컬 윤곽 분석/ })).toBeChecked();
  await expect(page.getByText('v1 서버(127.0.0.1:3219)가 꺼져 있습니다')).toBeVisible();
  await page.getByRole('radio', { name: DINO }).click();
  await expect(page.getByText('자동 탐지에 Grounding DINO (v1 서버)를 씁니다')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: DINO })).toBeChecked();

  const scene = await makeScene(request, 'v1 꺼짐', 'desk');
  await page.goto(`/scan/${scene.id}`);
  await page.getByRole('button', { name: '자동 탐지 실행' }).click();
  await expect(page.getByText('v1 서버(127.0.0.1:3219)가 꺼져 있습니다. 로컬 탐지기로 대신 찾았습니다')).toBeVisible();
  await expect(page.locator('svg [data-box]')).toHaveCount(4);
});

test('사진 안내 문구가 고른 탐지기를 따라간다', async ({ page, request }) => {
  const scene = await makeScene(request, '안내 문구', 'desk');
  const simple = page.getByText('배경이 단순한 사진에서 잘 듣습니다', { exact: false });
  const ai = page.getByText('그림에 생긴 박스는 지워 주세요', { exact: false });
  await page.goto(`/scan/${scene.id}`);
  await expect(simple).toBeVisible();
  for (const [radio, text] of [[DINO, ai], [/^로컬 윤곽 분석/, simple]] as const) {
    await page.goto('/transfer?tab=connect');
    await page.getByRole('radio', { name: radio }).click();
    await expect(page.getByText('자동 탐지에', { exact: false })).toBeVisible();
    await page.goto(`/scan/${scene.id}`);
    await expect(text).toBeVisible();
  }
});

test('v1이 켜져 있으면 그 결과를 박스로 받는다', async ({ page, request }) => {
  const v1 = await startFakeV1(3219);
  try {
    await page.goto('/transfer?tab=connect');
    await expect(page.getByText('연결할 수 있습니다')).toBeVisible();
    await page.getByRole('radio', { name: DINO }).click();
    const scene = await makeScene(request, 'v1 켜짐', 'desk');
    await page.goto(`/scan/${scene.id}`);
    await page.getByRole('button', { name: '자동 탐지 실행' }).click();
    await expect(page.getByText('박스 2개를 찾았습니다', { exact: false })).toBeVisible();
    await expect(page.locator('svg [data-box]')).toHaveCount(2);
    await expect.poll(async () => (await getScene(request, scene.id)).boxes.map((b) => [b.source, b.confidence]).sort()).toEqual([['auto', 0.41], ['auto', 0.62]]);
    expect(v1.sent.map((s) => s.path)).toEqual(['/api/detect']);
    expect(v1.stored).toBe(0);

    // 인쇄된 그림으로 보이는 것은 빼고 알리며, 원하면 넣을 수 있다
    await expect(page.getByText('그림으로 보이는 박스 1개를 뺐습니다', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: '그래도 넣기' }).click();
    await expect(page.locator('svg [data-box]')).toHaveCount(3);
    await expect(page.getByText('그림으로 보이는 박스', { exact: false })).toHaveCount(0);
  } finally {
    await v1.close();
  }
});

const box = (scene: { id: string }) => ({ id: `box-${scene.id}`, x: 900, y: 300, w: 300, h: 600, label: '', source: 'manual', confidence: null, figureId: null });

test('배경 지우기를 v1로 바꾸면 그 결과를 저장하고, 꺼지면 이유를 알린다', async ({ page, request }) => {
  const scene = await makeScene(request, '누끼', 'desk');
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [box(scene)] });
  const v1 = await startFakeV1(3219);
  try {
    await page.goto('/transfer?tab=connect');
    await page.getByRole('radio', { name: /^BiRefNet/ }).click();
    await expect(page.getByText('배경 지우기에 BiRefNet (v1 서버)를 씁니다')).toBeVisible();
    await page.goto(`/scan/${scene.id}?box=box-${scene.id}`);
    await page.getByRole('button', { name: '배경 지우고 저장' }).click();
    await expect(page.getByText('썸네일을 저장했습니다', { exact: false })).toBeVisible();
    expect(v1.sent.map((s) => s.path)).toEqual(['/api/matting']);
    expect((await getScene(request, scene.id)).boxes[0].crop).toMatch(/\.cut\.webp$/);
  } finally {
    await v1.close();
  }
  await page.getByRole('button', { name: '배경 지우고 저장' }).click();
  await expect(page.getByText('v1 서버(127.0.0.1:3219)가 꺼져 있습니다', { exact: false }).first()).toBeVisible();
});

test('사진으로 제품 찾기는 켜야 보이고, 누를 때만 보낸다', async ({ page, request }) => {
  const scene = await makeScene(request, '식별', 'desk');
  await request.put(`/api/scenes/${scene.id}/boxes`, { data: [box(scene)] });
  const url = `/scan/${scene.id}?box=box-${scene.id}`;
  await page.goto(url);
  await expect(page.getByText('어떤 피규어인가요')).toBeVisible();
  await expect(page.getByRole('button', { name: '사진으로 제품 찾기' })).toHaveCount(0);
  expect((await request.post(`/api/boxes/box-${scene.id}/identify`)).status()).toBe(409);

  const v1 = await startFakeV1(3219);
  try {
    await page.goto('/transfer?tab=connect');
    await expect(page.getByRole('radio', { name: /^쓰지 않음/ })).toBeChecked();
    await page.getByRole('radio', { name: /^Gemini/ }).click();
    await expect(page.getByText('사진으로 제품 찾기에 Gemini 검색 (v1 서버)를 씁니다')).toBeVisible();
    await page.goto(url);
    const find = page.getByRole('button', { name: '사진으로 제품 찾기' });
    await expect(find).toBeVisible();
    expect(v1.sent).toHaveLength(0);
    await find.click();
    await expect(page.getByText('시험 제품 1/7 완성품')).toBeVisible();
    expect(v1.sent.map((s) => s.path)).toEqual(['/api/identify']);

    // 고른 후보로 등록하면 받아 둔 제품 사진이 이 컴퓨터에 저장된다
    await page.getByRole('button', { name: '이 정보로 등록' }).first().click();
    await expect(page.getByLabel('제품명')).toHaveValue('시험 제품 1/7 완성품');
    await page.getByRole('button', { name: '찾은 제품 사진 쓰기' }).click();
    await page.getByRole('button', { name: '추가', exact: true }).click();
    await expect(page.getByText('시험이 추가됨')).toBeVisible();
    await expect.poll(async () => (await getScene(request, scene.id)).boxes[0].figureId).toBeTruthy();
    const f = await getFigure(request, (await getScene(request, scene.id)).boxes[0].figureId!);
    expect(f).toMatchObject({ character: '시험이', series: '시험 작품', category: 'scale', scale: '1/7', refUrl: 'https://example.com/item/1', imageW: 300, imageH: 400 });
    expect((await request.get(`/api/media/${f!.image}`)).ok()).toBe(true);
    expect(v1.sent).toHaveLength(1);
  } finally {
    await v1.close();
  }
});

test('CSV의 외부 썸네일은 고를 때만 내려받아 저장한다', async ({ page, request }) => {
  const v1 = await startFakeV1(3219);
  const csv = (n: string, url: string) => ({ name: 'old.csv', mimeType: 'text/csv', buffer: Buffer.from(`제품명,썸네일\n${n} 하나,${url}\n${n} 둘,${v1.url}/none.png\n`) });
  const find = async (name: string) => ((await (await request.get('/api/figures')).json()) as FigureView[]).find((f) => f.name === name);
  try {
    await page.goto('/transfer?tab=import');
    await page.locator('input[type=file]').setInputFiles(csv('썸네일 끔', `${v1.url}/thumb.png`));
    await expect(page.getByLabel('외부 사진 2장을 내려받아 대표 사진으로 저장')).not.toBeChecked();
    await page.getByRole('button', { name: '2개 가져오기' }).click();
    await expect(page.getByText('2개를 가져왔습니다', { exact: true })).toBeVisible();
    expect((await find('썸네일 끔 하나'))!.image).toBeNull();

    await page.goto('/transfer?tab=import');
    await page.locator('input[type=file]').setInputFiles(csv('썸네일 켬', `${v1.url}/thumb.png`));
    await page.getByLabel('외부 사진 2장을 내려받아 대표 사진으로 저장').check();
    await page.getByRole('button', { name: '2개 가져오기' }).click();
    await expect(page.getByText('사진은 1장 저장, 1장은 주소가 열리지 않아 뺐습니다', { exact: false })).toBeVisible();
    const f = (await find('썸네일 켬 하나'))!;
    expect(f).toMatchObject({ imageW: 300, imageH: 400 });
    expect((await request.get(`/api/media/${f.image}`)).ok()).toBe(true);
    expect((await find('썸네일 켬 둘'))!.image).toBeNull();

    // 받는 중에 그만두면 피규어는 남고 남은 사진만 받지 않는다. 그 사이 다른 화면으로 가면 그 화면에 둔다
    let asked = 0;
    await page.route('**/api/figures/*/image', async (route) => {
      asked++;
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    const names = [...'가나다라마바사아자차카타'];
    await page.goto('/transfer?tab=import');
    await page.locator('input[type=file]').setInputFiles({ name: 'many.csv', mimeType: 'text/csv', buffer: Buffer.from(`제품명,썸네일\n${names.map((n) => `멈춤 ${n.repeat(4)},${v1.url}/thumb.png`).join('\n')}\n`) });
    await page.getByLabel('외부 사진 12장을 내려받아 대표 사진으로 저장').check();
    await page.getByRole('button', { name: '12개 가져오기' }).click();
    await page.getByRole('button', { name: '사진 그만 받기' }).click();
    await expect(page.getByRole('button', { name: '다른 파일 고르기' })).toBeDisabled();
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '사진 스캔' }).click();
    await expect(page.getByText(/^12개를 가져왔습니다\. 사진은 \d+장 저장, \d+장은 받지 않았습니다$/)).toBeVisible();
    await expect(page).toHaveURL(/\/scan$/);
    expect(asked).toBeLessThan(12);
    expect(await find('멈춤 타타타타')).toBeTruthy();
  } finally {
    await v1.close();
  }
  // 이 컴퓨터 안의 다른 서버로는 보내지 않는다
  const f = (await find('썸네일 끔 하나'))!;
  const r = await request.post(`/api/figures/${f.id}/image`, { data: { url: 'http://127.0.0.1:3212/api/health' } });
  expect(r.status()).toBe(422);
  expect((await r.json()).error).toContain('내부 주소');
});
