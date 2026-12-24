import fs from 'node:fs';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Cabinet, FigureView, Scene } from '../src/lib/domain';

/** 테스트마다 자기 데이터를 만들어 쓴다. 서버와 DB를 나눠 쓰는 다른 테스트와 부딪히지 않는다. */
export async function makeFigure(request: APIRequestContext, data: Partial<FigureView> & { name: string }): Promise<FigureView> {
  const r = await request.post('/api/figures', { data });
  expect(r.status()).toBe(201);
  return r.json();
}
export async function makeCabinet(request: APIRequestContext, data: { name: string; width: number; depth: number; tiers: number[] }): Promise<Cabinet> {
  const r = await request.post('/api/cabinets', { data: { ...data, finish: 'glass', tiers: data.tiers.map((height, i) => ({ id: `t${i}`, height, cells: 1 })) } });
  expect(r.status()).toBe(201);
  return r.json();
}
export async function makeScene(request: APIRequestContext, name: string, seed = 'living'): Promise<Scene> {
  const r = await request.post('/api/scenes', { multipart: { title: name, file: { name: `${name}.webp`, mimeType: 'image/webp', buffer: fs.readFileSync(`seed/${seed}.webp`) } } });
  expect(r.status()).toBe(201);
  return r.json();
}
export const getFigure = async (request: APIRequestContext, id: string): Promise<FigureView | null> => {
  const r = await request.get(`/api/figures/${id}`);
  return r.ok() ? r.json() : null;
};
export const getScene = async (request: APIRequestContext, id: string): Promise<Scene> => (await request.get(`/api/scenes/${id}`)).json();
export const getCabinet = async (request: APIRequestContext, id: string): Promise<Cabinet> => ((await (await request.get('/api/cabinets')).json()) as Cabinet[]).find((c) => c.id === id)!;

export interface Pt {
  x: number;
  y: number;
}
/** 사람이 끄는 것처럼 누르고, 옮기고, 뗀다. steps를 1로 하면 아주 빠른 손놀림이 된다. */
export async function drag(page: Page, from: Pt, to: Pt, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}
export async function rect(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('화면에 없는 요소입니다');
  return b;
}
export const center = async (l: Locator): Promise<Pt> => {
  const b = await rect(l);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** 화면 오른쪽 밖으로 나간 글자들. 옆으로 밀어 볼 수 있는 칸 안에 있거나 일부러 숨긴 것은 뺀다. */
export const spilled = (page: Page) =>
  page.evaluate((width) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || r.right <= width + 1) continue;
      let p: HTMLElement | null = el;
      while (p && !/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) p = p.parentElement;
      if (!p || p === document.body || p === document.documentElement) out.push(el.textContent!.trim().slice(0, 40));
    }
    return out;
    // 휴대폰 흉내에서는 내용이 넘치면 innerWidth도 따라 커지므로 정해 둔 폭과 견준다
  }, page.viewportSize()!.width);
