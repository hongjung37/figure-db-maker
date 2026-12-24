import type { FigureView } from './domain';

/** 곡선의 세로축: 하나하나의 구매가, 그때까지 쓴 돈, 키 */
export type FlowMetric = 'price' | 'total' | 'height';
export interface FlowPoint { figure: FigureView; date: string; value: number }
/** from과 to는 points의 자리(양 끝 포함) */
export interface FlowSection { label: string; from: number; to: number }
export interface Flow {
  points: FlowPoint[];
  sections: FlowSection[];
  /** 가장 높은 자리. 누적처럼 끝이 늘 가장 높은 것이면 없다 */
  peak: number | null;
  /** 그린 범위에서 값을 적지 않아 뺀 수 */
  missing: number;
  /** 최근 것만 그리느라 뺀 수 */
  earlier: number;
}

const quarter = (d: string) => `${Number(d.slice(0, 4))}년 ${Math.ceil(Number(d.slice(5, 7)) / 3)}분기`;
const year = (d: string) => `${Number(d.slice(0, 4))}년`;

/** 한 점마다 재킷을 놓는 최대 수. 더 많으면 최근 것만 그린다 */
export const FLOW_MAX = 30;

/**
 * 가진 피규어를 산 순서대로 늘어놓는다. 구매일이 없는 것은 자리를 알 수 없어 넣지 않는다.
 * 쓴 돈 누적은 처음부터 쌓인 모양을 보는 것이라 언제나 전부 그린다.
 */
export function flowOf(figures: FigureView[], metric: FlowMetric, limit = metric === 'total' ? Infinity : FLOW_MAX): Flow {
  const mine = figures
    .filter((f) => f.status === 'owned' && f.purchaseDate)
    .sort((a, b) => a.purchaseDate!.localeCompare(b.purchaseDate!) || a.createdAt.localeCompare(b.createdAt));
  let total = 0;
  const all: FlowPoint[] = [];
  const blank: number[] = []; // 값이 없는 것 앞에 그려진 수
  for (const figure of mine) {
    total += figure.price ?? 0;
    const value = metric === 'total' ? total : metric === 'price' ? figure.price : figure.height;
    if (value == null) blank.push(all.length);
    else all.push({ figure, date: figure.purchaseDate!, value });
  }
  const points = all.slice(-limit);
  const earlier = all.length - points.length;
  const name = new Set(points.map((p) => quarter(p.date))).size <= 8 ? quarter : year;
  const sections: FlowSection[] = [];
  points.forEach((p, i) => {
    const label = name(p.date);
    const last = sections.at(-1);
    if (last?.label === label) last.to = i;
    else sections.push({ label, from: i, to: i });
  });
  const top = Math.max(...points.map((p) => p.value));
  return { points, sections, peak: metric === 'total' || points.length < 3 ? null : points.findIndex((p) => p.value === top), missing: blank.filter((n) => !earlier || n > earlier).length, earlier };
}

/** 점이 많아 다 놓을 수 없을 때 재킷을 놓을 자리. 비싼 것부터 고르되 서로 겹치지 않게 띄운다. 맨 끝(가장 최근)은 늘 넣는다 */
export function landmarks(points: FlowPoint[], slots: number): number[] {
  const gap = points.length / slots;
  const picked = points.length ? [points.length - 1] : [];
  const order = points.map((p, i) => [p.figure.price ?? 0, i] as const).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (const [price, i] of order) if (price > 0 && picked.every((k) => Math.abs(k - i) >= gap)) picked.push(i);
  return picked.sort((a, b) => a - b);
}

export interface Pt { x: number; y: number }
const r = (v: number) => Math.round(v * 100) / 100;

/**
 * 점을 모두 지나는 부드러운 곡선. 이웃한 두 점의 높이를 벗어나지 않아서,
 * 없는 봉우리나 골짜기를 그리지 않는다(단조 3차 보간).
 */
export function curve(pts: Pt[]): string {
  if (!pts.length) return '';
  const slope = pts.slice(1).map((p, i) => (p.y - pts[i].y) / (p.x - pts[i].x || 1));
  const tangent = pts.map((_, i) => {
    const a = slope[i - 1], b = slope[i];
    if (a === undefined || b === undefined) return a ?? b ?? 0;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return pts.slice(1).reduce((d, p, i) => {
    const q = pts[i];
    const t = (p.x - q.x) / 3;
    return `${d}C${r(q.x + t)} ${r(q.y + tangent[i] * t)} ${r(p.x - t)} ${r(p.y - tangent[i + 1] * t)} ${r(p.x)} ${r(p.y)}`;
  }, `M${r(pts[0].x)} ${r(pts[0].y)}`);
}

/** 곡선 아래를 채운 모양 */
export const under = (pts: Pt[], base: number) => (pts.length < 2 ? '' : `${curve(pts)}L${r(pts.at(-1)!.x)} ${r(base)}L${r(pts[0].x)} ${r(base)}Z`);

/** 0부터 시작하는 읽기 쉬운 눈금. 많아야 다섯 칸 */
export function ticksFor(max: number): number[] {
  const top = Math.max(1, max);
  let unit = 1;
  for (let e = 1; top / unit > 5; e *= 10) for (const k of [1, 2, 5]) if (top / unit > 5) unit = k * e;
  return Array.from({ length: Math.ceil(top / unit) + 1 }, (_, i) => i * unit);
}
