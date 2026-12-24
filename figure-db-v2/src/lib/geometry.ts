export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const MIN_BOX = 8;

/** 두 점으로 만든 사각형. 어느 방향으로 끌어도 되고 사진 밖은 잘린다 */
export function rectFrom(a: { x: number; y: number }, b: { x: number; y: number }, W: number, H: number): Rect {
  const cx = (v: number) => Math.max(0, Math.min(W, v));
  const cy = (v: number) => Math.max(0, Math.min(H, v));
  const x0 = cx(Math.min(a.x, b.x));
  const y0 = cy(Math.min(a.y, b.y));
  return { x: x0, y: y0, w: cx(Math.max(a.x, b.x)) - x0, h: cy(Math.max(a.y, b.y)) - y0 };
}

export function moveRect(r: Rect, dx: number, dy: number, W: number, H: number): Rect {
  return { ...r, x: Math.max(0, Math.min(W - r.w, r.x + dx)), y: Math.max(0, Math.min(H - r.h, r.y + dy)) };
}

/** 반대쪽 변은 고정한 채 손잡이가 달린 변만 옮긴다. 뒤집히지 않고 최소 크기에서 멈춘다. */
export function resizeRect(r: Rect, h: Handle, dx: number, dy: number, W: number, H: number): Rect {
  let { x, y } = r;
  let x1 = r.x + r.w;
  let y1 = r.y + r.h;
  if (h.includes('w')) x = Math.max(0, Math.min(x1 - MIN_BOX, x + dx));
  if (h.includes('e')) x1 = Math.min(W, Math.max(x + MIN_BOX, x1 + dx));
  if (h.includes('n')) y = Math.max(0, Math.min(y1 - MIN_BOX, y + dy));
  if (h.includes('s')) y1 = Math.min(H, Math.max(y + MIN_BOX, y1 + dy));
  return { x, y, w: x1 - x, h: y1 - y };
}

/** 박스를 덮는 정수 칸을 사진 안에서만 고른다. 사진 밖에 있는 박스면 null (손으로 고친 백업에서 올 수 있다) */
export function cropArea(r: Rect, W: number, H: number): { left: number; top: number; width: number; height: number } | null {
  const left = Math.max(0, Math.floor(r.x));
  const top = Math.max(0, Math.floor(r.y));
  const width = Math.min(W, Math.ceil(r.x + r.w)) - left;
  const height = Math.min(H, Math.ceil(r.y + r.h)) - top;
  return width > 0 && height > 0 ? { left, top, width, height } : null;
}

export function iou(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i);
}

/** 이미 있는 박스와 많이 겹치는 탐지 결과는 버린다 */
export const mergeDetections = <T extends Rect>(existing: Rect[], found: T[], limit = 0.45): T[] => found.filter((f) => !existing.some((e) => iou(e, f) > limit));

export interface View {
  k: number;
  tx: number;
  ty: number;
}
/** 화면의 한 점(px, py)을 고정한 채 확대·축소 */
export function zoomAt(v: View, px: number, py: number, factor: number, min: number, max: number): View {
  const k = Math.max(min, Math.min(max, v.k * factor));
  return { k, tx: px - ((px - v.tx) / v.k) * k, ty: py - ((py - v.ty) / v.k) * k };
}

export interface Point {
  x: number;
  y: number;
}
/** 두 손가락으로 벌리거나 모은 만큼 확대·축소하고, 함께 끈 만큼 옮긴다. from은 두 번째 손가락이 닿았을 때의 자리 */
export function pinchView(v: View, from: [Point, Point], to: [Point, Point], min: number, max: number): View {
  const mid = ([a, b]: [Point, Point]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const gap = ([a, b]: [Point, Point]) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const [m0, m1] = [mid(from), mid(to)];
  const z = zoomAt(v, m0.x, m0.y, gap(to) / gap(from), min, max);
  return { ...z, tx: z.tx + m1.x - m0.x, ty: z.ty + m1.y - m0.y };
}
