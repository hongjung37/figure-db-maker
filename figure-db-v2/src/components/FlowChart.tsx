'use client';
import { clsx } from 'clsx';
import { useEffect, useMemo, useState } from 'react';
import { useSideways } from '@/client/sideways';
import { dateLabel, displayName, won, wonShort, type FigureView } from '@/lib/domain';
import { curve, FLOW_MAX, flowOf, landmarks, ticksFor, under, type FlowMetric } from '@/lib/flow';
import { Cover } from './Cover';
import { Segmented, Turns } from './ui';

const H = 316; // 곡선이 그려지는 높이(px)
const TOP = 90; // 재킷 반쪽과 봉우리 글씨가 들어갈 위 여백
const LABEL: Record<FlowMetric, string> = { price: '구매가', total: '쓴 돈 누적', height: '키' };
const PEAK: Record<FlowMetric, string> = { price: '가장 비싼 것', total: '', height: '가장 큰 것' };

const SLOT = 62; // 재킷 하나가 차지하는 폭(px)
const SLOTS = 16; // 전부 그릴 때 재킷을 놓을 수 있는 칸

/**
 * 산 순서대로 이은 곡선. 점마다 재킷을 놓고, 누르면 옆 패널에 펼친다. 세로줄 칸은 분기다.
 * 누적은 전부 그린다. 점이 많으면 큰돈을 쓴 자리에만 재킷을 놓고, 나머지는 마우스로 짚어 본다.
 */
export function FlowChart({ figures, tone, picked, onPick }: { figures: FigureView[]; tone: (s: string) => number; picked?: string; onPick: (id: string, list: string[]) => void }) {
  const [metric, setMetric] = useState<FlowMetric>('price');
  const [hot, setHot] = useState<number | null>(null);
  const { points, sections, peak, missing, earlier } = useMemo(() => flowOf(figures, metric), [figures, metric]);
  const n = points.length;
  const dense = n > FLOW_MAX;
  const jackets = useMemo(() => (dense ? landmarks(points, SLOTS) : points.map((_, i) => i)), [points, dense]);
  const row = useSideways<HTMLDivElement>(`${metric} ${n}`);
  // 칸이 딱 맞게 나뉘도록 폭을 정한다
  const slots = dense ? SLOTS : n;
  const wide = row.width ? `${Math.max(1, slots / Math.max(1, Math.floor(row.width / SLOT))) * 100}%` : `max(100%, ${slots * SLOT}px)`;
  // 넘치면 최근 것부터 보이게 한다
  useEffect(() => { if (row.ref.current) row.ref.current.scrollLeft = row.ref.current.scrollWidth; }, [metric, n, wide, row.ref]);
  const ticks = ticksFor(Math.max(0, ...points.map((p) => p.value)));
  const max = ticks.at(-1)!;
  const y = (v: number) => TOP + (H - TOP) * (1 - v / max);
  /** 폭 전체를 1로 본 자리. 양 끝에 재킷 반쪽만큼 남긴다 */
  const x = (i: number) => (dense ? (0.5 + (i / (n - 1)) * (SLOTS - 1)) / SLOTS : (i + 0.5) / n);
  const edge = (i: number) => (i <= 0 ? 0 : i >= n ? 1 : (x(i - 1) + x(i)) / 2);
  const pts = points.map((p, i) => ({ x: x(i) * 1000, y: y(p.value) }));
  const show = (v: number) => (metric === 'height' ? `${v}cm` : won(v));
  const ids = points.map((p) => p.figure.id);
  const notes = [dense && '큰돈을 쓴 자리에 재킷을 놓았습니다', earlier > 0 && `최근 ${n}개만 그렸습니다`, missing > 0 && `${LABEL[metric]}를 적지 않은 ${missing}개는 뺐습니다`].filter(Boolean).join('. ');
  const near = (e: React.PointerEvent | React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) / r.width) * SLOTS - 0.5) / (SLOTS - 1) * (n - 1))));
  };
  const spot = hot == null ? undefined : points[hot];
  const now = dense ? points.findIndex((p) => p.figure.id === picked) : -1;
  const drawn = now >= 0 && !jackets.includes(now) ? [...jackets, now] : jackets;
  return (
    <section aria-label="수집 흐름">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="mr-auto">
          <h2 className="text-[20px]">수집 흐름</h2>
          <p className="text-[13.5px] text-ink2">산 순서대로 이었습니다. {notes && `${notes}.`}</p>
        </div>
        <Turns of={row} name="흐름" />
        <Segmented label="세로축" value={metric} onChange={(m) => { setMetric(m); setHot(null); }} options={(['price', 'total', 'height'] as const).map((value) => ({ value, label: LABEL[value] }))} />
      </div>
      {n === 0 ? (
        <p className="mt-5 border-y border-line py-12 text-center text-ink2">구매일과 {LABEL[metric] === '키' ? '키를' : '구매가를'} 적은 피규어가 생기면 여기에 곡선이 그려집니다.</p>
      ) : (
        <div className="mt-3 flex">
          <div aria-hidden className="num relative w-11 shrink-0 text-[12px] text-ink3">
            {ticks.map((t) => <span key={t} className="absolute right-2.5 -translate-y-1/2 whitespace-nowrap" style={{ top: y(t) }}>{metric === 'height' ? t : t ? wonShort(t) : 0}</span>)}
          </div>
          <div ref={row.ref} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
            {/* 동작 줄이기에서는 모든 변화에 짧은 전환이 걸려, 폭이 바뀌기 전 값으로 끝을 재게 된다 */}
            <div className="relative transition-none" style={{ width: wide, height: H + (dense ? 60 : 56) }}>
              {sections.map((s, i) => (
                <div key={s.from} className={clsx('absolute top-0', i % 2 === 0 && 'bg-panel')} style={{ left: `${edge(s.from) * 100}%`, width: `${(edge(s.to + 1) - edge(s.from)) * 100}%`, height: H }}>
                  <span className="num block truncate px-2.5 pt-1.5 text-[12.5px] text-ink3">{s.label}</span>
                </div>
              ))}
              <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden className="absolute inset-x-0 top-0 w-full" style={{ height: H }}>
                {ticks.map((t) => <line key={t} x1={0} x2={1000} y1={y(t)} y2={y(t)} stroke={t ? 'var(--line)' : 'var(--line2)'} strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
                <path d={under(pts, H)} fill="var(--mark)" opacity={0.09} />
                <path d={curve(pts)} fill="none" stroke="var(--mark)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </svg>
              {/* 재킷이 없는 점은 마우스로 짚는다. 키보드로는 재킷을 고른 뒤 옆 패널에서 앞뒤로 넘긴다 */}
              {dense && <div className="absolute inset-x-0 top-0 cursor-pointer" style={{ height: H }} onPointerMove={(e) => setHot(near(e))} onPointerLeave={() => setHot(null)} onClick={(e) => onPick(ids[near(e)], ids)} />}
              {spot && (
                <div aria-hidden className="pointer-events-none absolute inset-y-0 z-30" style={{ left: `${x(hot!) * 100}%` }}>
                  <span className="absolute w-px bg-mark/45" style={{ top: y(spot.value), height: H - y(spot.value) }} />
                  <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-mark ring-2 ring-wall" style={{ top: y(spot.value) }} />
                  <span className={clsx('num absolute whitespace-nowrap rounded-ctl bg-btn px-2.5 py-1 text-[12.5px] leading-snug text-btnink', x(hot!) < 0.12 ? 'left-0' : x(hot!) > 0.88 ? 'right-0' : '-translate-x-1/2')} style={{ top: y(spot.value) > 120 ? y(spot.value) - 74 : y(spot.value) + 16 }}>
                    <b className="block">{displayName(spot.figure)}, {won(spot.figure.price)}</b>{dateLabel(spot.date)}까지 {show(spot.value)}
                  </span>
                </div>
              )}
              <ol>
                {drawn.map((i) => {
                  const p = points[i];
                  const name = displayName(p.figure);
                  const on = picked === p.figure.id;
                  const top = i === peak;
                  // 양 끝의 글씨는 안쪽으로 붙여 잘리지 않게 한다
                  const side = i === 0 ? 'left-1 text-left' : i === n - 1 ? 'right-1 text-right' : 'left-1/2 -translate-x-1/2 text-center';
                  return (
                    <li key={p.figure.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={`${name}, ${dateLabel(p.date)}, ${LABEL[metric]} ${show(p.value)}`}
                        onClick={() => onPick(p.figure.id, ids)}
                        {...(dense && { onPointerEnter: () => setHot(i), onPointerLeave: () => setHot(null), onFocus: () => setHot(i), onBlur: () => setHot(null) })}
                        className={clsx('group absolute inset-y-0 -translate-x-1/2 hover:z-20 focus-visible:z-20', dense && 'pointer-events-none')}
                        style={{ left: `${x(i) * 100}%`, width: `${100 / slots}%`, minWidth: 48 }}
                      >
                        <span className={clsx('pointer-events-auto absolute left-1/2 z-10 block w-12 -translate-x-1/2 -translate-y-1/2 transition-[width,top] duration-300 group-hover:w-16 xl:w-13', (on || top) && 'outline-2 outline-offset-2 outline-obi')} style={{ top: y(p.value) }}>
                          <Cover figure={p.figure} tone={tone(p.figure.series)} title={false} />
                        </span>
                        {top && <span className={clsx('num absolute whitespace-nowrap text-[12px] font-semibold leading-tight text-obi group-hover:hidden', side)} style={{ top: y(p.value) - 66 }}>{PEAK[metric]}<br />{show(p.value)}</span>}
                        {!dense && <span className={clsx('num pointer-events-none absolute z-20 hidden whitespace-nowrap rounded-ctl bg-btn px-2.5 py-1 text-[12.5px] leading-snug text-btnink group-hover:block group-focus-visible:block', side)} style={{ top: y(p.value) + 40 > H - 30 ? y(p.value) - 84 : y(p.value) + 40 }}>
                          <b className="block">{show(p.value)}</b>{dateLabel(p.date)}
                        </span>}
                        <span className={clsx('absolute inset-x-0 truncate px-0.5 text-center text-[12.5px]', on ? 'font-bold text-ink' : 'text-ink2 group-hover:text-ink')} style={{ top: H + (dense ? 30 : 8) }}>{name}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
