import type { Figure } from './domain';
import { fold, norm as rawNorm, similarity } from './text';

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

export type DupInput = Pick<Figure, 'id' | 'name' | 'character' | 'series' | 'manufacturer' | 'scale' | 'category' | 'status'> & Partial<Pick<Figure, 'subtype'>>;
export interface DupHit {
  level: 'same' | 'likely';
  reason: string;
}

/** 번호로 읽으면 안 되는 숫자: 스케일(1/7), 크기(20cm), 수량(2체) */
const NOT_NUMBER = /1\s*\/\s*\d+|\d+(?:\.\d+)?\s*(?:cm|mm|센티|체|개|종|세트|pcs)/g;
/** 2.0, Ver.2, V3. 날짜(2026.12)는 잡지 않는다 */
const VERSION = /(?<![a-z])v(?:er)?\.?\s*(\d{1,2}(?:\.\d)?)(?!\.?\d)|(?<![\d.])(\d{1,2}\.\d)(?![\d.])/;
const DOLL = /넨돌|넨도로이드\s*돌(?![가-힣])|nendoroid\s*doll|ねんどろいど\s*どーる/;
const YEAR = /^(?:19[89]|20[0-4])\d$/;

/** 제품명에 적힌 판 구별 */
function edition(name: string) {
  const s = fold(name).replace(NOT_NUMBER, ' ');
  const v = VERSION.exec(s);
  const numbers = s.replace(VERSION, ' ').match(/\d+/g) ?? [];
  return {
    doll: DOLL.test(s),
    version: v ? Number(v[1] ?? v[2]) : 1,
    years: numbers.filter((x) => YEAR.test(x)).map(Number),
    others: numbers.filter((x) => !YEAR.test(x)).map(Number),
  };
}

/**
 * 이름은 비슷해도 판이 다른 제품인지 본다.
 * 버전과 넨돌은 적지 않은 쪽이 기본판이고, 연도와 번호는 빠뜨리고 적는 일이 흔해 둘 다 있을 때만 견준다.
 */
function otherEdition(a: string, b: string): boolean {
  const x = edition(a);
  const y = edition(b);
  const apart = (p: number[], q: number[]) => p.length > 0 && q.length > 0 && !p.some((n) => q.includes(n));
  return x.doll !== y.doll || x.version !== y.version || apart(x.years, y.years) || apart(x.others, y.others);
}

/** 두 항목이 같은 제품인지 판정한다. 비어 있는 칸은 반증으로 쓰지 않는다. */
export function compareFigures(a: DupInput, b: DupInput): DupHit | null {
  const conflict = (x: string, y: string) => !!norm(x) && !!norm(y) && norm(x) !== norm(y);
  if (a.category !== b.category || conflict(a.scale, b.scale) || conflict(a.manufacturer, b.manufacturer)) return null;
  // 굿즈는 '코마리 OP', '코마리 ED'처럼 이름이 짧아 비슷한 것만으로는 알 수 없다. 이름과 종류가 같을 때만 본다
  if (a.category === 'goods' && (conflict(a.subtype ?? '', b.subtype ?? '') || norm(a.name) !== norm(b.name))) return null;
  if (norm(a.name) && norm(a.name) === norm(b.name)) return { level: 'same', reason: '제품명이 같습니다' };
  if (conflict(a.character, b.character)) return null;
  const sameChar = !!norm(a.character) && norm(a.character) === norm(b.character) && !conflict(a.series, b.series);
  const sim = similarity(a.name, b.name);
  if (sim < (sameChar ? 0.6 : 0.88) || otherEdition(a.name, b.name)) return null;
  return { level: 'likely', reason: sameChar ? '캐릭터·제조사가 같고 제품명이 비슷합니다' : '제품명이 거의 같습니다' };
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
