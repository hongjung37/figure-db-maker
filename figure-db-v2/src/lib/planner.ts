import type { Cabinet, Category, Figure, Placement, Tier } from './domain';
import { josa } from './text';

/** 배치 계산은 전부 cm. x=왼쪽 벽에서, z=앞 유리에서의 거리. 순수 함수라 화면 없이 테스트한다. */

export interface Dims {
  w: number;
  h: number;
  d: number;
  /** 크기를 입력하지 않아 카테고리 평균값으로 대신했는지 */
  guessed: boolean;
}

const FALLBACK: Record<Category, [number, number, number]> = {
  scale: [13, 24, 13],
  sd: [8, 10, 6],
  action: [10, 15, 7],
  kit: [12, 15, 8],
  prize: [10, 18, 10],
  goods: [7, 12, 4],
  etc: [10, 12, 8],
};

export function dimsOf(f: Pick<Figure, 'width' | 'height' | 'depth' | 'category'>): Dims {
  const [w, h, d] = FALLBACK[f.category];
  return { w: f.width ?? w, h: f.height ?? h, d: f.depth ?? d, guessed: f.width == null || f.height == null || f.depth == null };
}

export type IssueKind = 'tall' | 'wide' | 'deep' | 'overlap' | 'divider' | 'nosize';
export interface Issue {
  kind: IssueKind;
  severity: 'error' | 'warn';
  text: string;
  /** 겹친 상대 */
  other?: string;
}

const EPS = 0.05;
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * 앞에서 본 그림에서 피규어를 바닥보다 얼마나 올려 그릴지(cm). 안쪽에 둘수록 높다(depth 0은 맨 앞, 1은 맨 뒤).
 * 남는 높이까지만 올린다. 들어가는 피규어의 머리가 위 선반에 잘려 보이지 않고, 넘치는 것은 넘친 만큼만 잘린다.
 */
export const liftOf = (tier: number, h: number, depth: number) => Math.min(0.5 + depth * 2.1, Math.max(0, tier - h));

export function overlapArea(a: Placement, A: Dims, b: Placement, B: Dims): number {
  const dx = Math.min(a.x + A.w, b.x + B.w) - Math.max(a.x, b.x);
  const dz = Math.min(a.z + A.d, b.z + B.d) - Math.max(a.z, b.z);
  return dx > EPS && dz > EPS ? dx * dz : 0;
}

export function checkPlacements(cab: Pick<Cabinet, 'width' | 'depth' | 'tiers'>, placements: Placement[], dims: Map<string, Dims>, nameOf: (id: string) => string = () => '옆 피규어'): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>();
  const push = (id: string, i: Issue) => out.set(id, [...(out.get(id) ?? []), i]);
  for (const tier of cab.tiers) {
    const here = placements.filter((p) => p.tierId === tier.id && dims.has(p.figureId));
    here.forEach((p, i) => {
      const s = dims.get(p.figureId)!;
      if (s.h > tier.height + EPS) push(p.figureId, { kind: 'tall', severity: 'error', text: `높이 ${f1(s.h - tier.height)}cm 초과` });
      if (p.x < -EPS || p.x + s.w > cab.width + EPS) push(p.figureId, { kind: 'wide', severity: 'error', text: `폭 ${f1(Math.max(-p.x, p.x + s.w - cab.width))}cm 초과` });
      if (p.z < -EPS || p.z + s.d > cab.depth + EPS) push(p.figureId, { kind: 'deep', severity: 'error', text: `깊이 ${f1(Math.max(-p.z, p.z + s.d - cab.depth))}cm 초과` });
      for (let c = 1; c < tier.cells; c++) {
        const wall = (cab.width / tier.cells) * c;
        if (p.x < wall - EPS && p.x + s.w > wall + EPS) {
          push(p.figureId, { kind: 'divider', severity: 'error', text: '칸막이에 걸림' });
          break;
        }
      }
      for (let j = i + 1; j < here.length; j++) {
        const q = here[j];
        if (overlapArea(p, s, q, dims.get(q.figureId)!) > 0) {
          push(p.figureId, { kind: 'overlap', severity: 'error', text: `${josa(nameOf(q.figureId), '와/과')} 겹침`, other: q.figureId });
          push(q.figureId, { kind: 'overlap', severity: 'error', text: `${josa(nameOf(p.figureId), '와/과')} 겹침`, other: p.figureId });
        }
      }
      if (s.guessed) push(p.figureId, { kind: 'nosize', severity: 'warn', text: '크기 미입력, 평균값 사용' });
    });
  }
  return out;
}

export interface TierUse {
  tierId: string;
  count: number;
  /** 바닥 면적 사용률 0..1 */
  floor: number;
  /** 가장 넓은 가로 빈자리(cm). 칸막이를 넘지 않는다 */
  gap: number;
  gapX: number;
  /** 가장 키 큰 피규어 위로 남는 높이 */
  headroom: number;
}

export function widestGap(cab: Pick<Cabinet, 'width'>, tier: Tier, placements: Placement[], dims: Map<string, Dims>): { gap: number; x: number } {
  let best = { gap: 0, x: 0 };
  const cw = cab.width / tier.cells;
  for (let c = 0; c < tier.cells; c++) {
    const lo = cw * c;
    const hi = lo + cw;
    const spans = placements
      .filter((p) => p.tierId === tier.id && dims.has(p.figureId))
      .map((p) => [Math.max(lo, p.x), Math.min(hi, p.x + dims.get(p.figureId)!.w)] as const)
      .filter(([a, b]) => b > a)
      .sort((a, b) => a[0] - b[0]);
    let cur = lo;
    for (const [a, b] of [...spans, [hi, hi] as const]) {
      if (a - cur > best.gap + EPS) best = { gap: a - cur, x: cur };
      cur = Math.max(cur, b);
    }
  }
  return best;
}

export function efficiency(cab: Cabinet, placements: Placement[], dims: Map<string, Dims>): { tiers: TierUse[]; floor: number; volume: number; count: number } {
  let used = 0;
  let vol = 0;
  let cap = 0;
  const tiers = cab.tiers.map((t): TierUse => {
    const here = placements.filter((p) => p.tierId === t.id && dims.has(p.figureId));
    let area = 0;
    let tall = 0;
    for (const p of here) {
      const s = dims.get(p.figureId)!;
      area += s.w * s.d;
      vol += s.w * s.d * Math.min(s.h, t.height);
      tall = Math.max(tall, s.h);
    }
    used += area;
    cap += cab.width * cab.depth * t.height;
    const g = widestGap(cab, t, placements, dims);
    return { tierId: t.id, count: here.length, floor: Math.min(1, area / (cab.width * cab.depth)), gap: g.gap, gapX: g.x, headroom: t.height - tall };
  });
  return {
    tiers,
    floor: Math.min(1, used / (cab.width * cab.depth * Math.max(1, cab.tiers.length))),
    volume: cap ? Math.min(1, vol / cap) : 0,
    count: placements.filter((p) => dims.has(p.figureId)).length,
  };
}

/** 놓은 자리 근처(reach cm 이내)에 겹치지 않는 자리가 있으면 그리로 붙인다. 없으면 놓은 그대로 둔다. */
export function snap(cab: Pick<Cabinet, 'width' | 'depth'>, tier: Tier, others: Placement[], dims: Map<string, Dims>, p: Placement, reach = 3): Placement {
  const s = dims.get(p.figureId);
  if (!s) return p;
  const clampX = (x: number) => Math.max(0, Math.min(cab.width - s.w, x));
  const base = { ...p, x: clampX(p.x), z: Math.max(0, Math.min(cab.depth - s.d, p.z)) };
  const walls = Array.from({ length: tier.cells + 1 }, (_, i) => (cab.width / tier.cells) * i);
  const here = others.filter((o) => o.tierId === tier.id && o.figureId !== p.figureId && dims.has(o.figureId));
  const ok = (x: number) => {
    if (x < -EPS || x + s.w > cab.width + EPS) return false;
    if (walls.slice(1, -1).some((w) => x < w - EPS && x + s.w > w + EPS)) return false;
    return !here.some((o) => overlapArea({ ...base, x }, s, o, dims.get(o.figureId)!) > 0);
  };
  const cands = [base.x, ...walls, ...walls.map((w) => w - s.w), ...here.flatMap((o) => [o.x + dims.get(o.figureId)!.w, o.x - s.w])];
  const best = cands.filter((x) => Math.abs(x - base.x) <= reach && ok(x)).sort((a, b) => Math.abs(a - base.x) - Math.abs(b - base.x))[0];
  return { ...base, x: round(best ?? base.x), z: round(base.z) };
}

const round = (n: number) => Math.round(n * 10) / 10;

export type Strategy = 'series' | 'height' | 'price';
export const STRATEGY_LABEL: Record<Strategy, string> = { series: '작품별', height: '키 순서', price: '가격 순서' };

type Item = Pick<Figure, 'id' | 'series' | 'price' | 'width' | 'height' | 'depth' | 'category'>;

function ordered(items: Item[], strategy: Strategy): Item[] {
  const h = (f: Item) => dimsOf(f).h;
  const list = [...items];
  if (strategy === 'height') return list.sort((a, b) => h(b) - h(a));
  if (strategy === 'price') return list.sort((a, b) => (b.price ?? -1) - (a.price ?? -1) || h(b) - h(a));
  // 작품별: 많이 모은 작품부터, 같은 작품 안에서는 키 큰 순
  const count = new Map<string, number>();
  for (const f of items) count.set(f.series, (count.get(f.series) ?? 0) + 1);
  return list.sort((a, b) => Number(!a.series) - Number(!b.series) || count.get(b.series)! - count.get(a.series)! || a.series.localeCompare(b.series, 'ko') || h(b) - h(a));
}

interface Lane {
  depth: number;
  used: number;
  items: { id: string; s: Dims }[];
}

/**
 * 선반 채우기. 한 줄로 여러 층에 고르게 나누는 것을 먼저 시도하고, 모자라면 폭을 더 쓰고, 그래도 모자라면 앞줄을 만든다.
 * 들어갈 곳이 없는 것은 unplaced로 돌려준다.
 */
export function arrange(cab: Pick<Cabinet, 'width' | 'depth' | 'tiers'>, items: Item[], strategy: Strategy, gap = 1.5): { placements: Placement[]; unplaced: string[] } {
  const run = (fill: number, maxLanes: number, bestFit: boolean) => {
    const cells = cab.tiers.flatMap((t, ti) => Array.from({ length: t.cells }, (_, c) => ({ t, ti, c, w: cab.width / t.cells, lanes: [] as Lane[] })));
    const unplaced: string[] = [];
    for (const f of ordered(items, strategy)) {
      const s = dimsOf(f);
      const order = cells.filter((c) => s.h <= c.t.height + EPS && s.w <= c.w + EPS && s.d <= cab.depth + EPS);
      if (bestFit) order.sort((a, b) => a.t.height - b.t.height || a.ti - b.ti || a.c - b.c);
      let done = false;
      for (const cell of order) {
        for (const lane of cell.lanes) {
          const depthOthers = cell.lanes.reduce((n, l) => n + (l === lane ? 0 : l.depth), 0);
          const need = Math.max(lane.depth, s.d);
          if (lane.used + gap + s.w <= cell.w * fill + EPS && depthOthers + need <= cab.depth + EPS) {
            lane.items.push({ id: f.id, s });
            lane.used += gap + s.w;
            lane.depth = need;
            done = true;
            break;
          }
        }
        if (done) break;
        if (cell.lanes.length < maxLanes && cell.lanes.reduce((n, l) => n + l.depth, 0) + s.d <= cab.depth + EPS) {
          cell.lanes.push({ depth: s.d, used: s.w, items: [{ id: f.id, s }] });
          done = true;
          break;
        }
      }
      if (!done) unplaced.push(f.id);
    }
    const placements: Placement[] = [];
    for (const cell of cells) {
      if (!cell.lanes.length) continue;
      const spareZ = (cab.depth - cell.lanes.reduce((n, l) => n + l.depth, 0)) / (cell.lanes.length + 1);
      let back = cab.depth - spareZ;
      for (const lane of cell.lanes) {
        const sumW = lane.items.reduce((n, i) => n + i.s.w, 0);
        const g = (cell.w - sumW) / (lane.items.length + 1);
        let x = cell.w * cell.c + g;
        for (const i of lane.items) {
          placements.push({ figureId: i.id, tierId: cell.t.id, x: Math.floor(x * 100) / 100, z: Math.max(0, Math.floor((back - (lane.depth + i.s.d) / 2) * 100) / 100) });
          x += i.s.w + g;
        }
        back -= lane.depth + spareZ;
      }
    }
    return { placements, unplaced };
  };
  let best: ReturnType<typeof run> | null = null;
  const tries: [number, number, boolean][] = [...[0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].flatMap((f): [number, number, boolean][] => [[f, 1, false], [f, 1, true]]), [1, 9, false], [1, 9, true]];
  for (const t of tries) {
    const r = run(...t);
    if (!best || r.unplaced.length < best.unplaced.length) best = r;
    if (!best.unplaced.length) break;
  }
  return best!;
}
