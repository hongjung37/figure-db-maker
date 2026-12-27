'use client';
import { clsx } from 'clsx';
import { Plus } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useFigures, useTones } from '@/client/data';
import { useUi } from '@/client/ui-state';
import { displayName, isGoods, todayISO, won } from '@/lib/domain';
import { boughtIn, groupBy, lifetime, yearTable, type GroupBy, type GroupRow, type Measure, type Scope, type YearRow } from '@/lib/yearly';
import { CoverRow } from '../collection/Gallery';
import { Button, Empty, Segmented } from '../ui';
import { YearBars } from './YearBars';

const MEASURES: { value: Measure; label: string }[] = [{ value: 'paid', label: '쓴 돈' }, { value: 'count', label: '산 개수' }, { value: 'avg', label: '한 개 평균' }];
type Kind = 'all' | 'figure' | 'goods';
const KINDS: { value: Kind; label: string }[] = [{ value: 'all', label: '전체' }, { value: 'figure', label: '피규어' }, { value: 'goods', label: '굿즈' }];
const TITLE: Record<Measure, string> = { paid: '해마다 쓴 돈', count: '해마다 산 ', avg: '한 개에 쓴 돈' };
const GROUPS: { by: GroupBy; title: string }[] = [{ by: 'series', title: '작품' }, { by: 'category', title: '분류' }, { by: 'manufacturer', title: '제조사' }, { by: 'band', title: '가격대' }];
/** 굿즈는 분류가 하나뿐이고 제조사를 적는 일이 드물다 */
const GOODS_GROUPS: typeof GROUPS = [{ by: 'series', title: '작품' }, { by: 'subtype', title: '종류' }, { by: 'band', title: '가격대' }];
const show = (m: Measure, v: number | null) => (v == null ? '—' : m === 'count' ? `${v}개` : won(v));
const yearName = (y: Scope) => (y === 'all' ? '지금까지' : y == null ? '연도 모름' : `${y}년`);

export function StatsPage() {
  const everything = useFigures();
  const tone = useTones();
  const { pick, picked, openNew } = useUi();
  const path = usePathname();
  const params = useSearchParams();
  const asked = params.get('year');
  const [measure, setMeasure] = useState<Measure>('paid');
  const [hot, setHot] = useState<Scope | undefined>();
  const today = todayISO();
  const thisYear = Number(today.slice(0, 4));
  const split = useMemo(() => ({ all: everything, figure: everything.filter((f) => !isGoods(f)), goods: everything.filter(isGoods) }), [everything]);
  // 둘 다 셀 것이 있을 때만 나눠 본다
  const mixed = useMemo(() => yearTable(split.figure, thisYear).length > 0 && yearTable(split.goods, thisYear).length > 0, [split, thisYear]);
  const kind: Kind = mixed ? (KINDS.find((k) => k.value === params.get('kind'))?.value ?? 'all') : 'all';
  const figures = split[kind];
  const noun = !split.goods.length || kind === 'figure' ? '피규어' : !split.figure.length || kind === 'goods' ? '굿즈' : '물건';
  const rows = useMemo(() => yearTable(figures, thisYear), [figures, thisYear]);
  const total = useMemo(() => lifetime(figures, thisYear), [figures, thisYear]);
  // 주소에 적힌 해가 목록에 없으면 전체를 보여 준다
  const cur = rows.find((r) => String(r.year ?? 'none') === asked);
  const scope: Scope = cur ? cur.year : 'all';
  const list = useMemo(() => boughtIn(figures, scope), [figures, scope]);
  const priced = useMemo(() => boughtIn(figures, 'all').reduce((n, f) => n + (f.price != null ? f.quantity : 0), 0), [figures]);
  const go = (y: Scope, k: Kind) => {
    const p = new URLSearchParams();
    if (y !== 'all') p.set('year', String(y ?? 'none'));
    if (k !== 'all') p.set('kind', k);
    window.history.replaceState(null, '', p.size ? `${path}?${p}` : path);
  };
  const setScope = (y: Scope) => go(y === scope ? 'all' : y, kind);

  if (!rows.length)
    return (
      <Empty title="아직 셀 것이 없습니다" action={<Button variant="solid" icon={Plus} onClick={() => openNew()}>피규어 추가</Button>}>
        구매일과 구매가를 적은 피규어가 생기면 해마다 얼마를 썼는지 여기에 그려집니다.
      </Empty>
    );
  const dated = rows.filter((r) => r.year != null);
  const unknown = rows.find((r) => r.year == null);
  const notes = [
    dated.some((r) => r.year === thisYear) && `올해는 ${Number(today.slice(5, 7))}월 ${Number(today.slice(8))}일까지입니다`,
    unknown && `산 해를 적지 않은 ${unknown.count}개는 표에만 있습니다`,
  ].filter(Boolean).join('. ');
  return (
    <div className="space-y-14">
      <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="text-[clamp(28px,2.6vw,44px)] font-extrabold leading-[1.1]">통계</h1>
          {mixed && <Segmented label="무엇을 셀지" value={kind} onChange={(k) => go(scope, k)} options={KINDS} />}
        </div>
        <dl className="grid w-full grid-cols-2 gap-x-9 gap-y-3 sm:flex sm:w-auto sm:flex-wrap">
          <Sum k="지금까지 쓴 돈" v={won(total.paid)} note={total.sold > 0 && `판 ${total.sold}개도 넣었습니다`} />
          <Sum k={`산 ${noun}`} v={`${total.count}개`} />
          <Sum k="한 개 평균" v={won(total.avg)} note={priced < total.count && `구매가를 적은 ${priced}개`} />
          <Sum k="한 해 평균" v={won(total.perYear)} />
        </dl>
      </header>

      <section aria-label="연도별" className="@container">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="mr-auto">
            <h2 className="text-[20px]">{TITLE[measure]}{measure === 'count' && noun}</h2>
            <p className="num text-[13.5px] text-ink2">해를 누르면 아래가 그해 것으로 바뀝니다. {notes && `${notes}.`}</p>
          </div>
          <Segmented label="잣대" value={measure} onChange={setMeasure} options={MEASURES} />
        </div>
        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-7 @min-[940px]:grid-cols-[minmax(0,1fr)_minmax(400px,.62fr)]">
          <YearBars rows={dated} measure={measure} scope={scope} hot={hot} onHot={setHot} onPick={setScope} tone={tone} show={(v) => show(measure, v)} />
          <YearTable rows={rows} total={total} measure={measure} scope={scope} hot={hot} onHot={setHot} onPick={setScope} />
        </div>
      </section>

      <div className="space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line pt-8">
          <div aria-live="polite">
            <h2 className="num text-[26px] font-extrabold">{yearName(scope)}</h2>
            <p className="num mt-0.5 text-[14.5px] text-ink2">{cur ? sentence(cur) : `${won(total.paid)}을 썼습니다. ${total.count}개를 샀습니다.`}</p>
          </div>
          {scope !== 'all' && <Button size="sm" onClick={() => setScope('all')}>전체 기간 보기</Button>}
        </div>
        {list.length > 0 && <CoverRow key={`${scope} ${kind}`} title="비싼 것부터" caption={(f) => won(f.price)} list={list.slice(0, 40)} tone={tone} picked={picked?.id} onOpen={(id) => pick(id, list.map((f) => f.id))} />}
        <section aria-label="어디에 썼나" className="@container">
          <h2 className="text-[20px]">{measure === 'count' ? '무엇을 샀나' : measure === 'avg' ? '무엇이 비쌌나' : '어디에 썼나'}</h2>
          <div className="mt-5 grid gap-x-12 gap-y-10 @min-[620px]:grid-cols-2 @min-[1180px]:grid-cols-4">
            {/* 가격대마다 평균을 내면 가격대를 되풀이할 뿐이다 */}
            {(kind === 'goods' ? GOODS_GROUPS : GROUPS).filter((g) => measure !== 'avg' || g.by !== 'band').map((g) => <Ranked key={`${g.by} ${scope} ${kind}`} title={g.title} rows={groupBy(figures, scope, g.by, measure)} measure={measure} />)}
          </div>
        </section>
      </div>
    </div>
  );
}

function sentence(r: YearRow): string {
  const out = [r.paid ? `${won(r.paid)}을 썼습니다` : '쓴 돈이 없습니다'];
  if (r.count) out.push(`${r.count}개를 샀습니다`);
  if (r.change) out.push(`${r.year! - 1}년보다 ${won(Math.abs(r.change))} ${r.change > 0 ? '더' : '덜'} 썼습니다`);
  if (r.due) out.push(`낼 돈이 ${won(r.due)} 있습니다`);
  if (r.top?.price) out.push(`가장 비싼 것은 ${displayName(r.top)}, ${won(r.top.price)}입니다`);
  return `${out.join('. ')}.`;
}

function Sum({ k, v, note }: { k: string; v: string; note?: string | false }) {
  return (
    <div>
      <dt className="text-[12.5px] text-ink3">{k}</dt>
      <dd className="whitespace-nowrap text-[clamp(17px,1.25vw,24px)] font-bold tracking-[-0.03em]">{v}</dd>
      {note && <dd className="num text-[12.5px] text-ink2">{note}</dd>}
    </div>
  );
}

/** 막대와 같은 값을 숫자로. 최근 해가 위로 온다 */
function YearTable({ rows, total, measure, scope, hot, onHot, onPick }: { rows: YearRow[]; total: { paid: number; count: number; avg: number | null }; measure: Measure; scope: Scope; hot?: Scope; onHot: (y?: Scope) => void; onPick: (y: Scope) => void }) {
  const on = (m: Measure) => (measure === m ? 'font-bold text-ink' : 'text-ink2');
  const order = [...rows.filter((r) => r.year != null).reverse(), ...rows.filter((r) => r.year == null)];
  return (
    <table className="num w-full self-start text-right text-[14px]">
      <caption className="sr-only">연도별 쓴 돈, 산 개수, 한 개 평균</caption>
      <thead className="text-[12.5px] text-ink3">
        <tr className="border-b border-line2 *:pb-1.5 *:font-medium">
          <th scope="col" className="pl-2 text-left">연도</th><th scope="col">쓴 돈</th><th scope="col">산 개수</th><th scope="col" className="pr-2">한 개 평균</th>
        </tr>
      </thead>
      <tbody>
        {order.map((r) => (
          <tr key={r.year} onPointerEnter={() => onHot(r.year)} onPointerLeave={() => onHot(undefined)} className={clsx('relative border-b border-line', r.year === scope ? 'bg-marksoft' : r.year === hot && 'bg-sunk')}>
            <th scope="row" className="py-0 text-left font-semibold">
              {/* 버튼 하나가 줄 전체를 덮는다 */}
              <button type="button" aria-pressed={r.year === scope} onClick={() => onPick(r.year)} className="min-h-10 pl-2 after:absolute after:inset-0">{yearName(r.year)}</button>
            </th>
            <td className={on('paid')}>{won(r.paid)}{r.due > 0 && <span className="block pb-1 text-[12.5px] font-normal text-amber">낼 돈 {won(r.due)}</span>}</td>
            <td className={on('count')}>{r.count}개</td>
            <td className={clsx('pr-2', on('avg'))}>{won(r.avg)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="*:py-2.5">
          <th scope="row" className="pl-2 text-left font-semibold">모두</th>
          <td className={on('paid')}>{won(total.paid)}</td>
          <td className={on('count')}>{total.count}개</td>
          <td className={clsx('pr-2', on('avg'))}>{won(total.avg)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

const FEW = 6;

function Ranked({ title, rows, measure }: { title: string; rows: GroupRow[]; measure: Measure }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...rows.map((r) => r[measure] ?? 0));
  return (
    <div>
      <h3 className="text-[15px]">{title}</h3>
      {rows.length === 0 && <p className="mt-2 text-[14px] text-ink2">적은 것이 없습니다.</p>}
      <ul className="mt-2">
        {(all ? rows : rows.slice(0, FEW)).map((r) => (
          <li key={r.key} className="py-1.5">
            <span className="flex justify-between gap-3 text-[14px]">
              <span className={clsx('truncate', !r.key && 'text-ink3')} title={r.label}>{r.label}</span>
              <span className="num shrink-0 font-semibold">{show(measure, r[measure])}</span>
            </span>
            <span className="mt-1 block h-[5px] bg-sunk"><span className="block h-full bg-mark transition-[width] duration-500" style={{ width: `${((r[measure] ?? 0) / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      {rows.length > FEW && <Button variant="ghost" size="sm" className="-ml-2.5 mt-1" onClick={() => setAll(!all)}>{all ? '접기' : `${rows.length - FEW}개 더 보기`}</Button>}
    </div>
  );
}
