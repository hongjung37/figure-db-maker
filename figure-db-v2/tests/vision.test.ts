import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scaleIn, toHit } from '@/lib/identify';
import { mattingProviders, pickIdentify, pickMatting, pickVision, visionProviders } from '@/providers';
import { legacyDino, toBoxes } from '@/providers/remote/legacy-dino';
import { legacyGemini, legacyLens } from '@/providers/remote/legacy-identify';
import type { VisionProvider } from '@/providers/types';
import { cutoutWithFallback } from '@/server/cutout';
import { detectWithFallback, type DetectEvent } from '@/server/detect';
import { fetchImage, isInner } from '@/server/remote-image';
import { startFakeV1, type FakeV1 } from './fake-v1';

const base: VisionProvider = { id: 'base', name: '기본', about: '', stages: [{ key: 'a', label: 'a' }], async *detect() { yield { type: 'done', boxes: [{ x: 1, y: 1, w: 5, h: 5, label: '', confidence: 0.5 }] }; } };
const run = async (size = { width: 2000, height: 1000 }) => {
  const out: DetectEvent[] = [];
  for await (const e of detectWithFallback('legacy-grounding-dino', Buffer.from('img'), size, legacyDino, base)) out.push(e);
  return out;
};
const boxesOf = (l: DetectEvent[]) => { const d = l.at(-1)!; return d.type === 'done' ? d.boxes : []; };
/** 단색 배경 위의 네모. 로컬 방식으로도 지울 수 있다 */
const plain = async () => sharp({ create: { width: 160, height: 160, channels: 3, background: '#e8e8e8' } }).composite([{ input: { create: { width: 60, height: 90, channels: 3, background: '#a03020' } }, left: 50, top: 40 }]).png().toBuffer();

let v1: FakeV1;
beforeEach(async () => {
  v1 = await startFakeV1();
  vi.stubEnv('FIGURE_DB_V1_URL', v1.url);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  expect(v1.stored).toBe(0);
  await v1.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('연동 고르기', () => {
  it('탐지와 배경 지우기는 모르는 이름이면 로컬로 돌아온다', () => {
    expect(visionProviders[0].id).toBe('local-contour');
    for (const id of ['', 'none']) {
      expect(pickVision(id).id).toBe('local-contour');
      expect(pickMatting(id).id).toBe('local-flood');
    }
    expect(pickVision('legacy-grounding-dino')).toBe(legacyDino);
    expect(pickMatting('legacy-birefnet')).toBe(mattingProviders[1]);
  });
  it('사진이 밖으로 나가는 식별은 고르기 전까지 없다', () => {
    expect(pickIdentify('')).toBeNull();
    expect(pickIdentify('none')).toBeNull();
    expect(pickIdentify('legacy-gemini')).toBe(legacyGemini);
  });
});

describe('v1 Grounding DINO', () => {
  it('박스를 원래 크기로 되돌리고 v1에는 사진을 남기지 않는다', async () => {
    const r = await run();
    expect(r.map((e) => e.type)).toEqual(['start', 'stage', 'stage', 'done']);
    expect(boxesOf(r)).toEqual([{ x: 200, y: 100, w: 400, h: 800, label: '', confidence: 0.62 }, { x: 1200, y: 200, w: 200, h: 600, label: '', confidence: 0.41 }, { x: 1600, y: 40, w: 300, h: 360, label: '', confidence: 0.35, printed: true }]);
    expect(v1.sent).toEqual([{ path: '/api/detect', form: 'check_printed=true' }]);
  });
  it('꺼져 있으면 이유를 알리고 로컬로 찾는다', async () => {
    await v1.close();
    const r = await run();
    expect(r[0]).toMatchObject({ type: 'fallback', reason: expect.stringContaining('꺼져 있습니다') });
    expect(r[1]).toMatchObject({ type: 'start', provider: '기본' });
    expect(boxesOf(r)).toHaveLength(1);
  });
  it('같은 포트의 다른 프로그램에는 사진을 보내지 않는다', async () => {
    v1.title = 'My Other App';
    expect((await run())[0]).toMatchObject({ type: 'fallback', reason: expect.stringContaining('다른 프로그램') });
    expect(v1.sent).toHaveLength(0);
  });
  it('저장 없는 API가 없는 예전 v1이면 사진을 보내지 않고 다시 켜 달라고 한다', async () => {
    v1.mode = 'old';
    expect((await run())[0]).toMatchObject({ type: 'fallback', reason: expect.stringContaining('다시 켜 주세요') });
    expect(v1.sent).toHaveLength(0);
  });
  it('v1이 도중에 실패하면 로컬로 찾고, 서버 안쪽 문구는 보여 주지 않는다', async () => {
    v1.mode = 'fail';
    const r = await run();
    expect(r.map((e) => e.type)).toEqual(['start', 'stage', 'fallback', 'start', 'done']);
    expect(JSON.stringify(r)).not.toContain('CUDA');
  });
  it('깨진 박스는 버린다', () => {
    expect(toBoxes({ width: 10, height: 10, boxes: [{ box: [1, 1, 1, 9], score: 1 }, { box: [0, 0, 5], score: 1 }, { box: [0, 0, 5, 5], score: 9 }] }, { width: 10, height: 10 })).toEqual([{ x: 0, y: 0, w: 5, h: 5, label: '', confidence: 1 }]);
    expect(() => toBoxes({ width: 0, height: 0, boxes: [] }, { width: 1, height: 1 })).toThrow('읽지 못했습니다');
    expect(() => toBoxes(null, { width: 1, height: 1 })).toThrow('읽지 못했습니다');
  });
});

describe('v1 배경 지우기', () => {
  it('투명한 가장자리를 잘라 낸 WebP를 준다', async () => {
    const r = await cutoutWithFallback('legacy-birefnet', await plain());
    expect(r.note).toBe('');
    expect(await sharp(r.data).metadata()).toMatchObject({ format: 'webp', width: 80, height: 200, hasAlpha: true });
    expect(v1.sent).toEqual([{ path: '/api/matting', form: 'background=transparent' }]);
  });
  it('못 쓰면 로컬 방식으로 지우고 이유를 알린다', async () => {
    v1.mode = 'fail';
    const r = await cutoutWithFallback('legacy-birefnet', await plain());
    expect(r.note).toContain('실패했습니다');
    expect(Math.abs((await sharp(r.data).metadata()).width - 60)).toBeLessThan(6);
  });
  it('전부 투명한 결과는 저장하지 않는다', async () => {
    v1.blank = true;
    expect((await cutoutWithFallback('legacy-birefnet', await plain())).note).toContain('찾지 못했습니다');
  });
  it('로컬로도 안 되면 두 이유를 함께 알린다', async () => {
    await v1.close();
    const flat = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#808080' } }).png().toBuffer();
    await expect(cutoutWithFallback('legacy-birefnet', flat)).rejects.toThrow(/꺼져 있습니다.*로컬 방식으로도/);
    await expect(cutoutWithFallback('', flat)).rejects.toThrow('배경이 복잡해');
  });
});

describe('사진으로 제품 찾기', () => {
  it('후보를 입력 칸에 맞게 바꾸고, 제품명이 없거나 위험한 주소는 뺀다', async () => {
    const hits = await legacyGemini.identify(Buffer.from('img'), 4);
    expect(hits).toMatchObject([
      { name: '시험 제품 1/7 완성품', character: '시험이', series: '시험 작품', category: 'scale', scale: '1/7', refUrl: 'https://example.com/item/1', thumbnail: `${v1.url}/thumb.png` },
      { name: '넨도로이드 시험이', category: 'sd', subtype: '넨도로이드', scale: '', refUrl: '', thumbnail: null },
    ]);
    expect(v1.sent).toEqual([{ path: '/api/identify', form: 'provider=gemini&top_k=4' }]);
  });
  it('v1에 키가 없으면 사진을 보내기 전에 알린다', async () => {
    expect(await legacyGemini.check!()).toEqual({ ok: true });
    expect(await legacyLens.check!()).toMatchObject({ ok: false, reason: expect.stringContaining('SERPAPI_API_KEY') });
    expect(v1.sent).toHaveLength(0);
  });
  it('실패해도 다시 부르지 않는다', async () => {
    v1.mode = 'fail';
    await expect(legacyGemini.identify(Buffer.from('img'), 4)).rejects.toThrow('실패했습니다 (500)');
    expect(v1.sent).toHaveLength(1);
  });
  it('굿즈 종류와 스케일을 읽는다', () => {
    expect(toHit({ title: '인형', inferred_type: '누이' })).toMatchObject({ category: 'goods', subtype: '누이' });
    expect(toHit({ title: 'x', inferred_type: 3, url: 5 })).toMatchObject({ category: 'etc', refUrl: '' });
    expect(toHit(null)).toBeNull();
    expect(['미쿠 1/7 스케일', '1/12 figma', '2026/1/7 발매', '1/1 실물 크기', '넨도 1／8'].map(scaleIn)).toEqual(['1/7', '1/12', '', '', '1/8']);
  });
});

describe('외부 사진 받기', () => {
  /** v1이 아닌 다른 내부 서버 */
  const other = async (fn: http.RequestListener) => {
    const s = http.createServer(fn);
    await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
    return { port: (s.address() as AddressInfo).port, close: () => new Promise((ok) => (s.closeAllConnections(), s.close(ok))) };
  };
  it('줄인 WebP로 바꿔 준다', async () => {
    expect(await sharp(await fetchImage(`${v1.url}/thumb.png`, 200)).metadata()).toMatchObject({ format: 'webp', width: 150, height: 200 });
  });
  it('이 컴퓨터나 공유기 안의 주소에는 가지 않는다', async () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.0.1', '172.20.0.1', '169.254.169.254', '0.0.0.0', '::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'x']) expect(isInner(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) expect(isInner(ip), ip).toBe(false);
    let hit = 0;
    const s = await other((_q, r) => (hit++, r.end('x')));
    try {
      for (const host of ['127.0.0.1', 'localhost', '[::1]']) await expect(fetchImage(`http://${host}:${s.port}/a.png`), host).rejects.toThrow();
      expect(hit).toBe(0);
    } finally {
      await s.close();
    }
    await expect(fetchImage('file:///c:/windows/win.ini')).rejects.toThrow('http 주소가 아닙니다');
  });
  it('사진이 아니면 버린다', async () => {
    await expect(fetchImage(`${v1.url}/openapi.json`)).rejects.toThrow();
    await expect(fetchImage(`${v1.url}/none`)).rejects.toThrow('404');
  });
});
