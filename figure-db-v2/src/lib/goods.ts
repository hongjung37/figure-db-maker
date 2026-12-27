import type { Figure } from './domain';

/** 굿즈의 종류. 적는 칸의 추천 목록이면서 표에서 묶음을 세우는 차례다. 여기에 없는 종류도 그대로 쓸 수 있다 */
export const GOODS_KINDS = ['키링', '아크릴', '캔뱃지', '브로마이드+포스터', '카드지갑', '누이', '옷', '책', '음악 앨범', '블루레이', '기타'];

const REST = GOODS_KINDS.indexOf('기타');
/** 목록에 없는 종류는 '기타' 앞에, 적지 않은 것은 맨 뒤에 둔다 */
const rank = (kind: string) => {
  const i = GOODS_KINDS.indexOf(kind);
  return !kind ? REST + 1 : i < 0 ? REST - 0.5 : i;
};

/** 종류끼리 모은다. 같은 종류 안의 차례는 받은 그대로다 */
export const byKind = <T extends Pick<Figure, 'subtype'>>(list: T[]): T[] =>
  [...list].sort((a, b) => rank(a.subtype) - rank(b.subtype) || a.subtype.localeCompare(b.subtype, 'ko'));

export interface Heap {
  /** 줄 수 */
  rows: number;
  /** 수량을 모두 더한 것 */
  quantity: number;
  price: number;
}
export function heapOf(list: Pick<Figure, 'quantity' | 'price'>[]): Heap {
  return { rows: list.length, quantity: list.reduce((n, f) => n + f.quantity, 0), price: list.reduce((n, f) => n + (f.price ?? 0), 0) };
}

/** 종류마다 몇 줄에 몇 개인지. byKind와 같은 차례다 */
export function kindsOf<T extends Pick<Figure, 'subtype' | 'quantity' | 'price'>>(list: T[]): Map<string, Heap> {
  const by = new Map<string, T[]>();
  for (const f of byKind(list)) by.set(f.subtype, [...(by.get(f.subtype) ?? []), f]);
  return new Map([...by].map(([k, l]) => [k, heapOf(l)]));
}
