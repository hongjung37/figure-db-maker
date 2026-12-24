import { describe, expect, it } from 'vitest';
import { assignCovers, COVERS, coverFit, obiOf } from '@/lib/cover';
import type { FigureView } from '@/lib/domain';
import { curve, flowOf, landmarks, ticksFor, under } from '@/lib/flow';

describe('재킷 색', () => {
  it('작품이 색보다 적으면 서로 다른 색을, 순서가 달라도 같은 색을 준다', () => {
    const names = ['가', '나', '다', '라', '마', '바', '사'];
    const a = assignCovers(names);
    expect(new Set(a.values()).size).toBe(COVERS);
    expect([...a.values()].every((t) => t >= 1 && t <= COVERS)).toBe(true);
    const b = assignCovers([...names].reverse());
    for (const n of names) expect(b.get(n)).toBe(a.get(n));
  });
  it('작품이 더 많아도 모두 색이 있고, 빈 작품은 뺀다', () => {
    const m = assignCovers(['', ...Array.from({ length: 30 }, (_, i) => `작품 ${i}`)]);
    expect(m.size).toBe(30);
    expect(m.has('')).toBe(false);
  });
});

describe('재킷 안에 놓기', () => {
  const base = { art: null, image: null, imageW: null, imageH: null, category: 'scale' } as const;
  it('키 큰 것은 아래를 자르고, 넓적한 것은 통째로 세우고, 배경 있는 사진은 채운다', () => {
    expect(coverFit({ ...base, art: 'serena' })).toMatchObject({ kind: 'bust' });
    expect(coverFit({ ...base, image: 'x.cut.webp', imageW: 900, imageH: 800 })).toMatchObject({ kind: 'whole' });
    expect(coverFit({ ...base, image: 'x.webp', imageW: 900, imageH: 800 })).toEqual({ kind: 'photo' });
  });
  it('어떤 비율이든 폭이 재킷을 넘지 않는다', () => {
    for (let w = 100; w <= 3000; w += 50) {
      const fit = coverFit({ ...base, image: 'x.cut.webp', imageW: w, imageH: 1000 });
      if (fit.kind !== 'photo') expect(fit.h * (w / 1000)).toBeLessThanOrEqual(0.825);
    }
  });
});

describe('띠지 글', () => {
  const up = (t: string) => obiOf(t).parts.filter((p) => p.kind === 'up').map((p) => p.text);
  const text = (t: string) => obiOf(t).parts.map((p) => p.text).join('');
  it('물음표와 느낌표, 두 자리 이하의 숫자만 바로 세운다', () => {
    expect(obiOf('누구? NO').parts).toEqual([{ text: '누구', kind: 'ko' }, { text: '?', kind: 'up' }, { text: ' NO', kind: 'side' }]);
    expect(up('정말로!? 86번 항구 2기')).toEqual(['!?', '86', '2']);
    expect(up('네온 항로 2099')).toEqual([]);
    expect(up('VX-07 No.6 B2')).toEqual([]);
  });
  it('쉼표는 띄어쓰기로 바꾸고 나머지 글자는 잃지 않는다', () => {
    expect(text('여름, 등대, 고래')).toBe('여름 등대 고래');
    expect(text('이 고요한 항구에 등불을!')).toBe('이 고요한 항구에 등불을!');
    expect(text('')).toBe('');
  });
  it('짧으면 크게 두고, 길면 글자 사이를 좁힌 다음 글자를 줄인다', () => {
    const [short, mid, long] = ['밤의 악단', '문 앞의 토끼는 누구입니까?', '바다가 들리는 언덕 위 작은 우체국'].map(obiOf);
    expect(mid.size).toBe(short.size);
    expect(mid.gap).toBeLessThan(short.gap);
    expect(long.size).toBeLessThan(mid.size);
    expect(long.parts.map((p) => p.text).join('')).toBe('바다가 들리는 언덕 위 작은 우체국');
  });
  it('그래도 넘치면 낱말이 끝나는 곳에서 끊는다', () => {
    expect(text('세상 끝의 도서관에서 너를 기다리는 사서와 고양이')).toBe('세상 끝의 도서관에서 너를 기다리는⋮');
    // 띄어쓰기가 없으면 들어가는 데까지만 적는다
    expect(text('가'.repeat(60))).toMatch(/^가{12,}⋮$/);
    expect(obiOf('A Very Long Title That Never Seems To End').parts.at(-1)!.text).toBe('⋮');
  });
});

const fig = (id: string, p: Partial<FigureView>) => ({ id, status: 'owned', price: null, height: null, purchaseDate: null, createdAt: id, ...p }) as FigureView;

describe('수집 흐름', () => {
  const list = [
    fig('c', { purchaseDate: '2026-05-02', price: 300, height: 20 }),
    fig('a', { purchaseDate: '2026-02-01', price: 100 }),
    fig('b', { purchaseDate: '2026-03-31', price: null, height: 25 }),
    fig('d', { purchaseDate: '2026-05-02', price: 200, height: 10 }),
    fig('x', { price: 999 }),
    fig('y', { status: 'preorder', purchaseDate: '2026-01-01', price: 999 }),
  ];
  it('산 순서대로 놓고, 구매일이 없거나 아직 갖지 않은 것은 뺀다', () => {
    const f = flowOf(list, 'price');
    expect(f.points.map((p) => p.figure.id)).toEqual(['a', 'c', 'd']);
    expect(f.missing).toBe(1);
    expect(f.peak).toBe(1);
    expect(f.sections).toEqual([{ label: '2026년 1분기', from: 0, to: 0 }, { label: '2026년 2분기', from: 1, to: 2 }]);
  });
  it('누적은 값이 없는 것도 자리를 지키고 봉우리를 표시하지 않는다', () => {
    const f = flowOf(list, 'total');
    expect(f.points.map((p) => p.value)).toEqual([100, 100, 400, 600]);
    expect(f.peak).toBeNull();
  });
  it('많으면 최근 것만 보여 주되 누적은 처음부터 센다', () => {
    const many = Array.from({ length: 40 }, (_, i) => fig(`f${String(i).padStart(2, '0')}`, { purchaseDate: `20${10 + (i >> 1)}-01-01`, price: 10 }));
    const f = flowOf(many, 'total', 10);
    expect(f.points).toHaveLength(10);
    expect(f.earlier).toBe(30);
    expect(f.points.at(-1)!.value).toBe(400);
    expect(flowOf(many, 'total', 30).sections[0].label).toBe('2015년');
  });
  it('구매가는 최근 것만, 누적은 전부 그린다. 뺀 수는 그린 범위에서만 센다', () => {
    const many = Array.from({ length: 80 }, (_, i) => fig(`f${String(i).padStart(2, '0')}`, { purchaseDate: `2026-01-${String(1 + (i % 28)).padStart(2, '0')}`, createdAt: String(i).padStart(3, '0'), price: i % 28 === 0 || i % 28 === 27 ? null : 10 }));
    const price = flowOf(many, 'price');
    expect(price.points).toHaveLength(30);
    // 1일의 것은 그린 범위보다 앞이고, 28일의 것만 범위 안이다
    expect(price.missing).toBe(2);
    expect(flowOf(many, 'total')).toMatchObject({ earlier: 0, missing: 0 });
    expect(flowOf(many, 'total').points).toHaveLength(80);
  });
  it('다 놓을 수 없으면 비싼 것부터, 겹치지 않게 놓고 맨 끝은 늘 넣는다', () => {
    const pts = Array.from({ length: 160 }, (_, i) => ({ figure: fig(`f${i}`, { price: i === 40 ? 900 : i === 45 ? 800 : i === 80 ? 700 : i % 7 }), date: '2026-01-01', value: i }));
    const at = landmarks(pts, 16);
    expect(at).toContain(40);
    expect(at).not.toContain(45);
    expect(at).toContain(80);
    expect(at.at(-1)).toBe(159);
    expect(at.length).toBeLessThanOrEqual(16);
    at.slice(1).forEach((v, i) => expect(v - at[i]).toBeGreaterThanOrEqual(10));
    expect(landmarks([], 16)).toEqual([]);
  });
  it('하나도 없으면 빈 값을 준다', () => {
    expect(flowOf([], 'price')).toEqual({ points: [], sections: [], peak: null, missing: 0, earlier: 0 });
  });
});

describe('곡선', () => {
  it('모든 점을 지나고 이웃한 두 점의 높이를 벗어나지 않는다', () => {
    const pts = [0, 90, 10, 10, 70, 71, 5].map((y, i) => ({ x: i * 50, y }));
    const seg = curve(pts).split(/[MC]/).filter(Boolean).slice(1).map((s) => s.split(' ').map(Number));
    seg.forEach(([, y1, , y2, x, y], i) => {
      const lo = Math.min(pts[i].y, pts[i + 1].y), hi = Math.max(pts[i].y, pts[i + 1].y);
      expect([x, y]).toEqual([pts[i + 1].x, pts[i + 1].y]);
      for (const v of [y1, y2]) expect(v >= lo - 0.01 && v <= hi + 0.01).toBe(true);
    });
    expect(curve([])).toBe('');
    expect(curve([{ x: 1, y: 2 }])).toBe('M1 2');
    expect(under([{ x: 1, y: 2 }], 9)).toBe('');
  });
  it('눈금은 0에서 시작해 가장 큰 값을 덮고 다섯 칸을 넘지 않는다', () => {
    for (const m of [0, 1, 7, 26, 279000, 1748000, 98765432]) {
      const t = ticksFor(m);
      expect(t[0]).toBe(0);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(m);
      expect(t.length).toBeLessThanOrEqual(6);
    }
    expect(ticksFor(279000)).toEqual([0, 100000, 200000, 300000]);
  });
});
