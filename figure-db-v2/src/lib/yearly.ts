import { CATEGORY_LABEL, type FigureView } from './domain';

/** 통계의 잣대: 쓴 돈, 산 개수, 한 개 평균 */
export type Measure = 'paid' | 'count' | 'avg';
/** null은 산 해를 적지 않은 것 */
export type Year = number | null;
export type Scope = Year | 'all';

export interface Tally {
  /** 그해에 낸 돈. 예약금, 잔금, 배송비를 낸 날로 나눈다. 판 물건이라도 돈은 썼으므로 넣는다 */
  paid: number;
  /** 그해에 산 개수. 한 줄에 여러 개를 묶어 적었으면 그 수량만큼 센다 */
  count: number;
  /** 그해에 산 것 한 개의 구매가 평균. 구매가를 적은 것만 센다 */
  avg: number | null;
}
export interface YearRow extends Tally {
  year: Year;
  /** 그해에 낼 돈 */
  due: number;
  /** 바로 앞 해보다 더 쓴 돈. 앞 해가 없거나 아직 오지 않은 해면 null */
  change: number | null;
  /** 그해에 산 것 가운데 가장 비싼 것 */
  top: FigureView | null;
}
export interface GroupRow extends Tally {
  key: string;
  label: string;
}

interface Entry {
  figure: FigureView;
  year: Year;
  paid: number;
  due: number;
  bought: boolean;
}

const yearOf = (d: string | null | undefined): Year => (d ? Number(d.slice(0, 4)) : null);

/** 피규어 하나가 해마다 남긴 돈과, 산 해 */
function entriesOf(f: FigureView): Entry[] {
  const at = new Map<Year, Entry>();
  const on = (year: Year) => {
    let e = at.get(year);
    if (!e) at.set(year, (e = { figure: f, year, paid: 0, due: 0, bought: false }));
    return e;
  };
  for (const p of f.payments) {
    if (p.paidDate) on(yearOf(p.paidDate)).paid += p.amount;
    else if (p.dueDate && f.status !== 'sold') on(yearOf(p.dueDate)).due += p.amount;
  }
  if (f.status === 'owned' || f.status === 'sold') {
    const own = f.payments.filter((p) => p.kind !== 'shipping');
    const paid = own.flatMap((p) => p.paidDate ?? []).sort();
    const e = on(yearOf(f.purchaseDate ?? paid[0]));
    e.bought = true;
    // 구매일이 없으면 결제 내역도 없다. 얼마인지는 알므로 그 돈을 빠뜨리지 않는다
    if (!own.length) e.paid += f.price ?? 0;
  }
  return [...at.values()];
}

function tally(list: Entry[]): Tally {
  const bought = list.filter((e) => e.bought);
  const priced = bought.filter((e) => e.figure.price != null);
  const items = (l: Entry[]) => l.reduce((n, e) => n + e.figure.quantity, 0);
  return { paid: list.reduce((n, e) => n + e.paid, 0), count: items(bought), avg: priced.length ? Math.round(priced.reduce((n, e) => n + e.figure.price!, 0) / items(priced)) : null };
}

const dear = (a: FigureView, b: FigureView) => (b.price ?? -1) - (a.price ?? -1) || a.name.localeCompare(b.name, 'ko');
const within = (all: FigureView[], scope: Scope) => all.flatMap(entriesOf).filter((e) => scope === 'all' || e.year === scope);

/** 빈 해를 채우는 한도. 연도를 잘못 적은 것 하나가 표를 수백 줄로 늘리지 않게 한다 */
const MAX_SPAN = 40;

/** 해마다 한 줄. 아무것도 안 산 해도 넣고, 산 해를 모르는 것은 맨 뒤에 따로 둔다 */
export function yearTable(all: FigureView[], thisYear: number): YearRow[] {
  const by = new Map<Year, Entry[]>();
  for (const e of all.flatMap(entriesOf)) if (e.paid || e.due || e.bought) by.set(e.year, [...(by.get(e.year) ?? []), e]);
  const known = [...by.keys()].filter((y) => y != null).sort((a, b) => a - b);
  const [first, last] = [known[0], known[known.length - 1]];
  const years: Year[] = known.length && last - first < MAX_SPAN ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : [...known];
  if (by.has(null)) years.push(null);
  const rows = years.map((year): YearRow => {
    const list = by.get(year) ?? [];
    return { year, ...tally(list), due: list.reduce((n, e) => n + e.due, 0), change: null, top: list.filter((e) => e.bought).map((e) => e.figure).sort(dear)[0] ?? null };
  });
  rows.forEach((r, i) => { if (i && r.year != null && r.year <= thisYear && rows[i - 1].year === r.year - 1) r.change = r.paid - rows[i - 1].paid; });
  return rows;
}

/** 지금까지를 통틀어. perYear는 처음 산 해부터 올해까지로 나눈다 */
export function lifetime(all: FigureView[], thisYear: number): Tally & { perYear: number | null; sold: number } {
  const rows = yearTable(all, thisYear);
  const dated = rows.filter((r) => r.year != null && r.year <= thisYear);
  const spent = dated.reduce((n, r) => n + r.paid, 0);
  return { ...tally(all.flatMap(entriesOf)), perYear: spent ? Math.round(spent / (thisYear - dated[0].year! + 1)) : null, sold: all.filter((f) => f.status === 'sold').length };
}

/** 그해에 산 피규어. 비싼 것부터 */
export const boughtIn = (all: FigureView[], scope: Scope): FigureView[] => within(all, scope).filter((e) => e.bought).map((e) => e.figure).sort(dear);

export type GroupBy = 'series' | 'category' | 'subtype' | 'manufacturer' | 'band';

const BANDS: [min: number, label: string][] = [[0, '3만원 미만'], [30_000, '3만~5만원'], [50_000, '5만~10만원'], [100_000, '10만~20만원'], [200_000, '20만원 이상']];
/** 한 개 값으로 나눈다 */
const bandOf = (f: FigureView) => (f.price == null ? '' : String(BANDS.findLastIndex(([min]) => f.price! / f.quantity >= min)));

/** 무엇에 썼는지 나눈다. 가격대는 싼 것부터, 나머지는 잣대가 큰 것부터. 적지 않은 것은 맨 뒤에 둔다 */
export function groupBy(all: FigureView[], scope: Scope, by: GroupBy, measure: Measure): GroupRow[] {
  const m = new Map<string, Entry[]>();
  for (const e of within(all, scope)) {
    const key = by === 'band' ? bandOf(e.figure) : e.figure[by];
    m.set(key, [...(m.get(key) ?? []), e]);
  }
  const name = (key: string) => (by === 'band' ? BANDS[Number(key)][1] : by === 'category' ? CATEGORY_LABEL[key as keyof typeof CATEGORY_LABEL] : key);
  return [...m]
    .map(([key, list]): GroupRow => ({ key, label: key ? name(key) : '미입력', ...tally(list) }))
    .filter((r) => r[measure])
    .sort((a, b) => Number(!a.key) - Number(!b.key) || (by === 'band' ? a.key.localeCompare(b.key) : b[measure]! - a[measure]!) || a.label.localeCompare(b.label, 'ko'));
}
