'use client';
import { clsx } from 'clsx';
import { useEffect } from 'react';
import { useSideways } from '@/client/sideways';
import { wonShort } from '@/lib/domain';
import { ticksFor } from '@/lib/flow';
import type { Measure, Scope, YearRow } from '@/lib/yearly';
import { Cover } from '../Cover';
import { Turns } from '../ui';

const H = 250; // 막대가 서는 높이(px)
const TOP = 26; // 가장 높은 막대 위에 값을 적을 자리
const SLOT = 62; // 한 해가 차지하는 가장 좁은 폭(px)

/** 해마다 막대 하나. 아래에는 그해에 산 가장 비싼 피규어의 재킷을 세운다 */
export function YearBars({ rows, measure, scope, hot, onHot, onPick, tone, show }: { rows: YearRow[]; measure: Measure; scope: Scope; hot?: Scope; onHot: (y?: Scope) => void; onPick: (y: Scope) => void; tone: (s: string) => number; show: (v: number | null) => string }) {
  const n = rows.length;
  const row = useSideways<HTMLDivElement>(n);
  // 막대가 반만 걸치지 않도록 한 화면에 딱 떨어지게 나눈다
  const wide = row.width ? `${Math.max(1, n / Math.max(1, Math.floor(row.width / SLOT))) * 100}%` : `max(100%, ${n * SLOT}px)`;
  // 넘치면 최근 해부터 보이게 한다
  useEffect(() => { if (row.ref.current) row.ref.current.scrollLeft = row.ref.current.scrollWidth; }, [n, wide, row.ref]);
  if (!n) return <p className="border-y border-line py-12 text-center text-ink2">구매일을 적은 피규어가 생기면 여기에 막대가 그려집니다.</p>;
  const due = (r: YearRow) => (measure === 'paid' ? r.due : 0);
  const tops = rows.map((r) => (r[measure] ?? 0) + due(r));
  const ticks = ticksFor(Math.max(...tops));
  const max = ticks.at(-1)!;
  const px = (v: number) => (v / max) * (H - TOP);
  const best = Math.max(...tops);
  const short = (v: number) => (measure === 'count' ? String(v) : v ? wonShort(v) : '0');
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-4 text-[13px] text-ink2 empty:hidden">
        {rows.some((r) => due(r)) && <span className="flex gap-5"><span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-mark" />낸 돈</span><span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-ambermark" />낼 돈</span></span>}
        {(row.before || row.after) && <span className="ml-auto"><Turns of={row} name="해" /></span>}
      </div>
      <div className="flex">
        <div aria-hidden className="num relative w-11 shrink-0 text-[12px] text-ink3">
          {ticks.map((t) => <span key={t} className="absolute right-2.5 -translate-y-1/2 whitespace-nowrap" style={{ top: H - px(t) }}>{short(t)}</span>)}
        </div>
        <div ref={row.ref} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div className="relative transition-none" style={{ width: wide }}>
            {ticks.map((t) => <span key={t} aria-hidden className={clsx('absolute inset-x-0 h-px', t ? 'bg-line' : 'bg-line2')} style={{ top: H - px(t) }} />)}
            <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {rows.map((r, i) => {
                const v = r[measure];
                const on = r.year === scope;
                const later = due(r);
                // 고른 해가 있으면 나머지 막대를 흐리게 한다. 값은 계속 읽혀야 하므로 글씨는 그대로 둔다
                const dim = scope !== 'all' && !on && r.year !== hot && 'opacity-40';
                return (
                  <li key={r.year}>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`${r.year}년, ${show(v)}${later ? `, 낼 돈 ${show(later)}` : ''}`}
                      onClick={() => onPick(r.year)}
                      onPointerEnter={() => onHot(r.year)}
                      onPointerLeave={() => onHot(undefined)}
                      onFocus={() => onHot(r.year)}
                      onBlur={() => onHot(undefined)}
                      className="group relative block w-full pb-1"
                    >
                      <span className="relative flex flex-col items-center justify-end" style={{ height: H }}>
                        {!!tops[i] && <span className={clsx('num mb-1 whitespace-nowrap text-[12.5px] leading-tight', tops[i] === best && n > 1 ? 'font-bold text-obi' : 'font-semibold text-ink')}>{short(tops[i])}</span>}
                        {later > 0 && <span className={clsx('w-6 rounded-t-[4px] bg-ambermark transition-opacity duration-200', v && 'mb-0.5', dim)} style={{ height: Math.max(2, px(later) - (v ? 2 : 0)) }} />}
                        {!!v && <span className={clsx('w-6 bg-mark transition-[height,opacity] duration-300', !later && 'rounded-t-[4px]', dim)} style={{ height: Math.max(2, px(v)) }} />}
                      </span>
                      <span className={clsx('num mx-auto mt-1.5 block w-fit rounded-ctl px-2 py-0.5 text-[13px]', on ? 'bg-marksoft font-bold text-ink' : 'text-ink2 group-hover:bg-sunk group-hover:text-ink', r.year === hot && !on && 'bg-sunk text-ink')}>{r.year}</span>
                      <span aria-hidden className={clsx('mx-auto mt-1.5 block w-11', on && r.top && 'outline-2 outline-offset-2 outline-obi')}>{r.top ? <Cover figure={{ ...r.top, status: undefined }} tone={tone(r.top.series)} title={false} /> : <span className="block aspect-square" />}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
