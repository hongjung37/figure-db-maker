import { addMonths, CATEGORY_LABEL, displayName, type FigureView, type PaymentKind } from './domain';

export interface Bucket {
  key: string;
  label: string;
  count: number;
}

export interface MonthCell {
  ym: string;
  paid: number;
  due: number;
  payments: { figureId: string; name: string; kind: PaymentKind; amount: number; date: string; paid: boolean }[];
  releases: { figureId: string; name: string; date: string }[];
}

export interface Stats {
  owned: number;
  preorder: number;
  wish: number;
  sold: number;
  /** 보유 중인 항목의 구매가 합 */
  cost: number;
  /** 보유 중인 항목의 추정가 합. 추정가가 없으면 구매가로 대신한다 */
  value: number;
  estimatedCount: number;
  depositPaid: number;
  depositUnpaid: number;
  balanceUnpaid: number;
  /** 기한이 지났는데 안 낸 돈 */
  overdue: number;
  soldGain: number;
  byCategory: Bucket[];
  byScale: Bucket[];
  byManufacturer: Bucket[];
  bySeries: Bucket[];
}

function bucket(items: FigureView[], key: (f: FigureView) => string, label: (k: string) => string): Bucket[] {
  const m = new Map<string, number>();
  for (const f of items) m.set(key(f), (m.get(key(f)) ?? 0) + 1);
  return [...m]
    .map(([k, count]) => ({ key: k, label: k ? label(k) : '미입력', count }))
    .sort((a, b) => Number(!a.key) - Number(!b.key) || b.count - a.count || a.label.localeCompare(b.label, 'ko'));
}

export function computeStats(all: FigureView[], today: string): Stats {
  const by = (s: string) => all.filter((f) => f.status === s);
  const owned = by('owned');
  const active = all.filter((f) => f.status !== 'sold');
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const pays = active.flatMap((f) => f.payments);
  const unpaid = pays.filter((p) => !p.paidDate);
  const id = (k: string) => k;
  return {
    owned: owned.length,
    preorder: by('preorder').length,
    wish: by('wish').length,
    sold: by('sold').length,
    cost: sum(owned.map((f) => f.price ?? 0)),
    value: sum(owned.map((f) => f.estimate ?? f.price ?? 0)),
    estimatedCount: owned.filter((f) => f.estimate != null).length,
    depositPaid: sum(by('preorder').flatMap((f) => f.payments).filter((p) => p.kind === 'deposit' && p.paidDate).map((p) => p.amount)),
    depositUnpaid: sum(unpaid.filter((p) => p.kind === 'deposit').map((p) => p.amount)),
    balanceUnpaid: sum(unpaid.filter((p) => p.kind !== 'deposit').map((p) => p.amount)),
    overdue: sum(unpaid.filter((p) => p.dueDate && p.dueDate < today).map((p) => p.amount)),
    soldGain: sum(by('sold').map((f) => (f.soldPrice ?? 0) - (f.price ?? 0))),
    byCategory: bucket(owned, (f) => f.category, (k) => CATEGORY_LABEL[k as keyof typeof CATEGORY_LABEL] ?? k),
    byScale: bucket(owned, (f) => f.scale, id),
    byManufacturer: bucket(owned, (f) => f.manufacturer, id),
    bySeries: bucket(owned, (f) => f.series, id),
  };
}

/** from(YYYY-MM)부터 count개월. 판매한 물건이라도 돈은 썼으므로 지출에는 넣는다. */
export function monthlyTimeline(all: FigureView[], from: string, count: number): MonthCell[] {
  const cells = Array.from({ length: count }, (_, i): MonthCell => ({ ym: addMonths(from, i), paid: 0, due: 0, payments: [], releases: [] }));
  const at = new Map(cells.map((c) => [c.ym, c]));
  for (const f of all) {
    const name = displayName(f);
    for (const p of f.payments) {
      const date = p.paidDate ?? p.dueDate;
      const c = date && at.get(date.slice(0, 7));
      if (!date || !c) continue;
      if (p.paidDate) c.paid += p.amount;
      else c.due += p.amount;
      c.payments.push({ figureId: f.id, name, kind: p.kind, amount: p.amount, date, paid: !!p.paidDate });
    }
    const r = f.releaseDate && at.get(f.releaseDate.slice(0, 7));
    if (f.releaseDate && r && f.status !== 'sold') r.releases.push({ figureId: f.id, name, date: f.releaseDate });
  }
  for (const c of cells) {
    c.payments.sort((a, b) => a.date.localeCompare(b.date));
    c.releases.sort((a, b) => a.date.localeCompare(b.date));
  }
  return cells;
}
