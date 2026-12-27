import { displayName, SELECTIONS, STATUSES, type FigureView, type Status } from './domain';
import { searchScore } from './text';

export const FACETS = ['series', 'subtype', 'manufacturer', 'category', 'scale', 'shop', 'selection'] as const;
export type Facet = (typeof FACETS)[number];
/** 탭마다 고를 수 있는 것 */
export const TAB_FACETS: Record<Tab, Facet[]> = { figure: ['series', 'manufacturer', 'category', 'scale', 'shop', 'selection'], goods: ['series', 'subtype', 'manufacturer', 'shop', 'selection'] };
export type Tab = 'figure' | 'goods';
export type SortKey = 'createdAt' | 'character' | 'name' | 'series' | 'manufacturer' | 'subtype' | 'scale' | 'status' | 'quantity' | 'price' | 'estimate' | 'purchaseDate' | 'releaseDate' | 'shop' | 'rating' | 'height' | 'hasBox' | 'selection';
export interface Sort {
  key: SortKey;
  dir: 'asc' | 'desc';
}
export interface Query {
  tab: Tab;
  q: string;
  status: Status[];
  /** 값 '-'는 미입력 */
  facets: Partial<Record<Facet, string>>;
  dup: boolean;
  /** 한 번도 안 찍은 것만. 사진 앱을 연결했을 때 쓴다 */
  unshot: boolean;
  sort: Sort[];
}

const SORT_KEYS: SortKey[] = ['createdAt', 'character', 'name', 'series', 'manufacturer', 'subtype', 'scale', 'status', 'quantity', 'price', 'estimate', 'purchaseDate', 'releaseDate', 'shop', 'rating', 'height', 'hasBox', 'selection'];

export function parseQuery(p: URLSearchParams): Query {
  const facets: Query['facets'] = {};
  // 분류를 굿즈로 거르던 예전 주소는 굿즈 탭으로 연다
  const tab: Tab = p.get('tab') === 'goods' || p.get('category') === 'goods' ? 'goods' : 'figure';
  for (const f of TAB_FACETS[tab]) {
    const v = p.get(f);
    if (v) facets[f] = v;
  }
  return {
    tab,
    q: p.get('q') ?? '',
    status: (p.get('status') ?? '').split(',').filter((s): s is Status => (STATUSES as readonly string[]).includes(s)),
    facets,
    dup: p.get('dup') === '1',
    unshot: tab === 'figure' && p.get('unshot') === '1',
    sort: (p.get('sort') ?? '').split(',').flatMap((s): Sort[] => {
      const [k, d] = s.split(':');
      return SORT_KEYS.includes(k as SortKey) ? [{ key: k as SortKey, dir: d === 'desc' ? 'desc' : 'asc' }] : [];
    }),
  };
}

export function stringifyQuery(q: Query): string {
  const p = new URLSearchParams();
  if (q.tab === 'goods') p.set('tab', 'goods');
  if (q.q) p.set('q', q.q);
  if (q.status.length) p.set('status', q.status.join(','));
  for (const f of TAB_FACETS[q.tab]) if (q.facets[f]) p.set(f, q.facets[f]!);
  if (q.dup) p.set('dup', '1');
  if (q.unshot && q.tab === 'figure') p.set('unshot', '1');
  if (q.sort.length) p.set('sort', q.sort.map((s) => `${s.key}:${s.dir}`).join(','));
  return p.toString();
}

/** 1/7 → 0.142…. 숫자로 정렬해야 1/12가 1/7보다 작게 온다 */
function scaleValue(s: string): number | null {
  const m = s.match(/^\s*1\s*[/:]\s*(\d+(?:\.\d+)?)/);
  return m ? 1 / Number(m[1]) : null;
}

function valueOf(f: FigureView, k: SortKey): string | number | null {
  switch (k) {
    case 'character':
      return displayName(f);
    case 'scale':
      return scaleValue(f.scale);
    case 'status':
      return STATUSES.indexOf(f.status);
    case 'selection':
      // 필요, 고민, 불필요 차례. 그 밖의 말은 뒤에 둔다
      return !f.selection ? null : SELECTIONS.includes(f.selection) ? SELECTIONS.indexOf(f.selection) : SELECTIONS.length;
    case 'hasBox':
      return f.hasBox == null ? null : Number(f.hasBox);
    default:
      return f[k] === '' ? null : f[k];
  }
}

/** 빈 값은 방향과 상관없이 항상 뒤로 보낸다 */
export function sortFigures(list: FigureView[], sorts: Sort[]): FigureView[] {
  if (!sorts.length) return list;
  return [...list].sort((a, b) => {
    for (const { key, dir } of sorts) {
      const x = valueOf(a, key);
      const y = valueOf(b, key);
      if (x === y) continue;
      if (x == null) return 1;
      if (y == null) return -1;
      const c = typeof x === 'string' ? x.localeCompare(String(y), 'ko', { numeric: true }) : x - (y as number);
      if (c) return dir === 'asc' ? c : -c;
    }
    return 0;
  });
}

/** unshot은 사진 앱이 알려 준 목록. 아직 모르면 그 조건은 건너뛴다 */
export function filterFigures(list: FigureView[], q: Query, dupIds?: Set<string>, unshot?: Set<string>): FigureView[] {
  return list.filter((f) => {
    if (q.status.length && !q.status.includes(f.status)) return false;
    if (q.dup && !dupIds?.has(f.id)) return false;
    if (q.unshot && unshot && !unshot.has(f.id)) return false;
    for (const k of FACETS) {
      const want = q.facets[k];
      if (want && f[k] !== (want === '-' ? '' : want)) return false;
    }
    return !q.q.trim() || searchScore(q.q, [f.character, f.name, f.series, f.manufacturer, f.shop, f.scale, f.subtype, f.note]) > 0;
  });
}

/** 열 머리글 클릭: 오름 → 내림 → 해제. add(Shift)면 기존 정렬 뒤에 덧붙인다. */
export function toggleSort(sorts: Sort[], key: SortKey, add: boolean): Sort[] {
  const cur = sorts.find((s) => s.key === key);
  const next: Sort | null = !cur ? { key, dir: 'asc' } : cur.dir === 'asc' ? { key, dir: 'desc' } : null;
  if (!add) return next ? [next] : [];
  if (!cur) return [...sorts, next!];
  return next ? sorts.map((s) => (s.key === key ? next : s)) : sorts.filter((s) => s.key !== key);
}
