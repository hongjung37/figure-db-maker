import type { Placement } from './domain';

/** 배치 화면의 되돌리기 한 칸 */
export interface Layout {
  /** 이 진열장에 놓인 것 */
  here: Placement[];
  /** 이때는 다른 진열장에 있었지만 나중에 이리로 가져온 것의 원래 자리 */
  away: Placement[];
}

const same = (a?: Placement, b?: Placement) => (a && b ? a.tierId === b.tierId && a.x === b.x && a.z === b.z : a === b);
function changed(from: Placement[], to: Placement[]): Set<string> {
  const a = new Map(from.map((p) => [p.figureId, p]));
  const b = new Map(to.map((p) => [p.figureId, p]));
  return new Set([...a.keys(), ...b.keys()].filter((id) => !same(a.get(id), b.get(id))));
}
/** 순서는 따지지 않는다 */
export const samePlacements = (a: Placement[], b: Placement[]) => a === b || !changed(a, b).size;

/** 이 화면 밖에서 from이 to로 바뀐 만큼만 배치에 입힌다. 나머지 피규어는 그대로 둔다. */
export function follow(from: Placement[], to: Placement[]): (v: Layout) => Layout {
  const ids = changed(from, to);
  const next = to.filter((p) => ids.has(p.figureId));
  const added = new Set(next.map((p) => p.figureId));
  return (v) => (ids.size ? { here: [...v.here.filter((p) => !ids.has(p.figureId)), ...next], away: v.away.filter((p) => !added.has(p.figureId)) } : v);
}

/** 다른 진열장에서 가져오기 전의 기록에 원래 자리를 적어, 되돌리면 그리로 돌아가게 한다 */
export const cameFrom = (p: Placement) => (v: Layout): Layout =>
  [...v.here, ...v.away].some((x) => x.figureId === p.figureId) ? v : { ...v, away: [...v.away, p] };
