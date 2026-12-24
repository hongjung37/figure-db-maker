import type { Figure } from './domain';
import { norm as rawNorm, similarity } from './text';

/** 수천 개를 서로 견줄 때 같은 글자를 되풀이해 다듬지 않도록 기억해 둔다 */
const memo = new Map<string, string>();
function norm(s: string): string {
  let v = memo.get(s);
  if (v === undefined) {
    if (memo.size > 20000) memo.clear();
    memo.set(s, (v = rawNorm(s)));
  }
  return v;
}

export type DupInput = Pick<Figure, 'id' | 'name' | 'character' | 'series' | 'manufacturer' | 'scale' | 'category' | 'status'>;
export interface DupHit {
  level: 'same' | 'likely';
  reason: string;
}

/** 두 항목이 같은 제품인지 판정한다. 비어 있는 칸은 반증으로 쓰지 않는다. */
export function compareFigures(a: DupInput, b: DupInput): DupHit | null {
  const conflict = (x: string, y: string) => !!norm(x) && !!norm(y) && norm(x) !== norm(y);
  if (a.category !== b.category || conflict(a.scale, b.scale) || conflict(a.manufacturer, b.manufacturer)) return null;
  if (norm(a.name) && norm(a.name) === norm(b.name)) return { level: 'same', reason: '제품명이 같습니다' };
  if (conflict(a.character, b.character)) return null;
  const sameChar = !!norm(a.character) && norm(a.character) === norm(b.character) && !conflict(a.series, b.series);
  const sim = similarity(a.name, b.name);
  if (sameChar && sim >= 0.6) return { level: 'likely', reason: '캐릭터·제조사가 같고 제품명이 비슷합니다' };
  if (sim >= 0.88) return { level: 'likely', reason: '제품명이 거의 같습니다' };
  return null;
}

export const pairKey = (a: string, b: string) => [a, b].sort().join('~');

export interface DupGroup<T> {
  items: T[];
  level: DupHit['level'];
  reason: string;
}

/** 이미 판 물건은 중복으로 보지 않는다. ignored에는 사용자가 '의도한 중복'이라고 표시한 쌍이 들어온다. */
export function findDuplicates<T extends DupInput>(list: T[], ignored: Set<string> = new Set()): DupGroup<T>[] {
  const items = list.filter((f) => f.status !== 'sold');
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const info = new Map<number, DupHit>();
  // 카테고리별로 나눠 비교 횟수를 줄인다
  const buckets = new Map<string, number[]>();
  items.forEach((f, i) => {
    const arr = buckets.get(f.category) ?? [];
    arr.push(i);
    buckets.set(f.category, arr);
  });
  for (const idx of buckets.values())
    for (let a = 0; a < idx.length; a++)
      for (let b = a + 1; b < idx.length; b++) {
        const i = idx[a];
        const j = idx[b];
        if (ignored.has(pairKey(items[i].id, items[j].id))) continue;
        const hit = compareFigures(items[i], items[j]);
        if (!hit) continue;
        const ri = find(i);
        const rj = find(j);
        const prev = info.get(ri) ?? info.get(rj);
        parent[rj] = ri;
        info.set(ri, prev?.level === 'same' ? prev : hit);
      }
  const groups = new Map<number, T[]>();
  items.forEach((f, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), f]);
  });
  return [...groups].filter(([, g]) => g.length > 1).map(([r, g]) => ({ items: g, ...(info.get(r) ?? { level: 'likely' as const, reason: '' }) }));
}
