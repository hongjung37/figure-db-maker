import type { Figure, Payment } from './domain';

type Priced = Pick<Figure, 'status' | 'price' | 'purchaseDate'>;

/** 구매가와 구매일로 저절로 만드는 '구매' 한 건. 갖고 있거나 판 것에만 만든다 */
export const purchaseOf = (f: Priced): { amount: number; paidDate: string } | null =>
  (f.status === 'owned' || f.status === 'sold') && f.price && f.purchaseDate ? { amount: f.price, paidDate: f.purchaseDate } : null;

/**
 * 결제 내역 가운데 저절로 만든 '구매'. 구매가와 구매일이 그대로 들어 있는 것만 그렇게 본다.
 * 직접 적은 '구매'(예약 중에 미리 낸 돈, 낼 날짜가 있는 돈)는 값이 달라 걸리지 않으므로 구매가를 따라 바꾸거나 지우지 않는다.
 * 배송비는 구매가와 따로 드는 돈이라 함께 있어도 된다.
 */
export function autoPurchase<P extends Pick<Payment, 'kind' | 'amount' | 'dueDate' | 'paidDate'>>(f: Priced, payments: P[]): P | undefined {
  const want = purchaseOf(f);
  const [p, ...more] = payments.filter((x) => x.kind !== 'shipping');
  return want && p && !more.length && p.kind === 'full' && !p.dueDate && p.amount === want.amount && p.paidDate === want.paidDate ? p : undefined;
}
