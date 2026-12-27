'use client';
import { clsx } from 'clsx';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSideways } from '@/client/sideways';
import { aspectOf } from '@/lib/cover';
import { dateLabel, displayName, isCutout, STATUS_LABEL, won, type FigureView } from '@/lib/domain';
import { dimsOf } from '@/lib/planner';
import { Cover } from '../Cover';
import { FigureArt } from '../FigureArt';
import { Turns } from '../ui';

export type Item = Pick<FigureView, 'id' | 'name' | 'character' | 'series' | 'manufacturer' | 'category' | 'status' | 'price' | 'art' | 'image' | 'imageW' | 'imageH' | 'height' | 'width' | 'depth'> & Partial<Pick<FigureView, 'purchaseDate' | 'scale' | 'subtype' | 'quantity'>>;
type Tone = (series: string) => number;
type Views = { list: Item[]; tone: Tone; dupIds?: Set<string>; picked?: string; onOpen: (id: string) => void };

const markOf = (f: Item, dup?: boolean) => [f.status !== 'owned' && STATUS_LABEL[f.status], dup && '중복'].filter(Boolean).join(', ');

/** 옆 패널이 열려 줄이 다시 나뉘어도 고른 것이 화면 밖으로 밀려나지 않게 한다 */
function useKeepInView(picked?: string) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked) root.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [picked]);
  return root;
}

function CoverButton({ figure: f, tone, dup, on, onOpen, caption }: { figure: Item; tone: number; dup?: boolean; on: boolean; onOpen: (id: string) => void; caption?: string }) {
  const name = displayName(f);
  const mark = markOf(f, dup);
  return (
    <button type="button" aria-pressed={on} onClick={() => onOpen(f.id)} className="group block w-full text-left">
      <span className={clsx('relative block transition-transform duration-200 ease-out group-hover:-translate-y-1', on && 'outline-2 outline-offset-3 outline-obi')}>
        <Cover figure={f} tone={tone} />
        {mark && <span className="absolute bottom-0 right-0 bg-[rgb(6_14_25/.82)] px-2 py-0.5 text-[12px] font-semibold text-white">{mark}</span>}
      </span>
      <span className="mt-2.5 block truncate text-[15.5px] font-bold leading-snug tracking-[-0.02em] wide:text-[17px]">{name}</span>
      <span className="block truncate text-[13px] text-ink2">{caption ?? (f.category === 'goods' ? [f.subtype, (f.quantity ?? 1) > 1 && `${f.quantity}개`].filter(Boolean).join(', ') || f.series : f.name !== name ? f.name : f.manufacturer || f.series)}</span>
    </button>
  );
}

/** 재킷을 크게 늘어놓는다. 작품은 띠지와 색으로 알 수 있으니 아래에는 이름과 제품명만 적는다. */
export function Covers({ list, tone, dupIds, picked, onOpen }: Views) {
  const root = useKeepInView(picked);
  return (
    <div ref={root}>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(178px,1fr))] sm:gap-x-5 sm:gap-y-7 wide:grid-cols-[repeat(auto-fill,minmax(236px,1fr))]">
        {list.map((f) => <li key={f.id} className="scroll-my-6"><CoverButton figure={f} tone={tone(f.series)} dup={dupIds?.has(f.id)} on={picked === f.id} onOpen={onOpen} /></li>)}
      </ul>
    </div>
  );
}

/** 옆으로 넘기는 재킷 한 줄. 한 번에 보이는 만큼씩 넘긴다. 다 보이면 버튼이 없다. caption을 주면 제품명 대신 적는다. */
export function CoverRow({ title, more, list, tone, picked, onOpen, caption }: Views & { title: string; more?: ReactNode; caption?: (f: Item) => string }) {
  const row = useSideways<HTMLUListElement>(list.length);
  return (
    <section aria-label={title} className="@container">
      <div className="mb-1.5 flex min-h-9 items-center gap-4">
        <h2 className="mr-auto text-[20px]">{title}</h2>
        {more}
        <Turns of={row} name="재킷" />
      </div>
      <ul ref={row.ref} className="cover-row">
        {list.map((f) => <li key={f.id}><CoverButton figure={f} tone={tone(f.series)} on={picked === f.id} onOpen={onOpen} caption={caption?.(f)} /></li>)}
      </ul>
    </section>
  );
}

const COLS = 'grid grid-cols-[2ch_56px_minmax(0,1fr)_auto] items-center gap-x-4 sm:grid-cols-[2.4ch_60px_minmax(0,1.5fr)_minmax(0,1fr)_auto] md:grid-cols-[2.4ch_60px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,.8fr)_96px] @min-[980px]:grid-cols-[2.4ch_60px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,.9fr)_64px_112px_112px]';

/** 셋리스트처럼 순서가 붙은 목록. grouped면 작품마다 소제목을 달고 합을 적는다. */
export function Setlist({ list, tone, dupIds, picked, onOpen, grouped, prices = true }: Views & { grouped?: boolean; prices?: boolean }) {
  const root = useKeepInView(picked);
  const parts: { series: string; items: Item[]; from: number }[] = [];
  list.forEach((f, i) => {
    const last = parts.at(-1);
    if (!grouped && last) last.items.push(f);
    else if (last && last.series === f.series) last.items.push(f);
    else parts.push({ series: f.series, items: [f], from: i });
  });
  return (
    <div ref={root} className="@container space-y-9">
      {parts.map((p) => (
        <section key={p.from} aria-label={grouped ? p.series || '작품 미입력' : undefined}>
          {grouped && (
            <h2 className="mb-2 flex items-baseline gap-3 text-[18px]">
              {p.series || '작품 미입력'}
              <span className="num text-[13px] font-normal tracking-normal text-ink2">{p.items.length}개{prices && p.items.some((f) => f.price != null) && `, ${won(p.items.reduce((n, f) => n + (f.price ?? 0), 0))}`}</span>
            </h2>
          )}
          <ol className="border-t border-line">
            {p.items.map((f, i) => {
              const on = picked === f.id;
              const name = displayName(f);
              const mark = markOf(f, dupIds?.has(f.id));
              return (
                <li key={f.id} className="scroll-my-6 border-b border-line">
                  <button type="button" aria-pressed={on} onClick={() => onOpen(f.id)} className={clsx(COLS, 'group w-full px-2 py-2 text-left transition-colors', on ? 'bg-marksoft' : 'hover:bg-sunk')}>
                    <span className={clsx('num text-right text-[14px]', on ? 'font-bold text-obi' : 'text-ink3')}>{p.from + i + 1}</span>
                    <Cover figure={f} tone={tone(f.series)} title={false} />
                    <span className="min-w-0"><span className="flex items-baseline gap-2"><b className="truncate text-[15.5px] font-bold tracking-[-0.02em]">{name}</b>{mark && <span className="shrink-0 text-[12.5px] font-semibold text-amber">{mark}</span>}</span><span className="block truncate text-[13px] text-ink2">{f.name !== name ? f.name : f.scale || f.manufacturer}</span></span>
                    <span className={clsx('hidden truncate text-[14px] text-ink2 sm:block')}>{grouped ? f.manufacturer : f.series}</span>
                    <span className="hidden truncate text-[14px] text-ink2 md:block">{grouped ? f.scale : f.manufacturer}</span>
                    <span className="num hidden text-right text-[13.5px] text-ink2 @min-[980px]:block">{f.height != null && `${f.height}cm`}</span>
                    <span className="num hidden text-right text-[13.5px] text-ink2 @min-[980px]:block">{f.purchaseDate && dateLabel(f.purchaseDate)}</span>
                    <span className="num text-right text-[14px] font-semibold">{prices ? f.price != null && won(f.price) : f.height != null && <span className="font-normal text-ink2 @min-[980px]:hidden">{f.height}cm</span>}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

/** 모두 같은 축척으로 한 바닥에 세워 키를 견준다. 뒤의 가로줄은 10cm 간격이다. */
export function Lineup({ list, picked, onOpen }: Pick<Views, 'list' | 'picked' | 'onOpen'>) {
  const tallest = Math.max(10, ...list.map((f) => dimsOf(f).h));
  const cm = (v: number) => `calc(var(--gh) * ${(v / tallest).toFixed(4)})`;
  const ruler = `repeating-linear-gradient(to top, var(--line) 0 1px, transparent 1px ${cm(10)})`;
  return (
    <div style={{ '--gh': 'clamp(230px, 21vw, 560px)' } as React.CSSProperties}>
      <p className="mb-3 text-[13px] text-ink2">뒤의 가로줄은 10cm 간격입니다. 높이를 적지 않은 것은 분류별 평균으로 세웠습니다.</p>
      <ul className="flex flex-wrap">
        {list.map((f) => {
          const h = dimsOf(f).h;
          return (
            <li key={f.id} className="mb-9 grow" style={{ flexBasis: `max(96px, calc(${cm(h)} * ${aspectOf(f).toFixed(3)} + 28px))`, maxWidth: 'calc(var(--gh) * 1.5)' }}>
              <button type="button" aria-pressed={picked === f.id} onClick={() => onOpen(f.id)} className="group block w-full text-center">
                <span className="flex items-end justify-center" style={{ height: 'calc(var(--gh) + 20px)', background: ruler }}>
                  <FigureArt figure={f} className={clsx('max-w-[calc(100%-16px)] transition-transform duration-200 group-hover:-translate-y-1', f.status === 'wish' && isCutout(f) && 'opacity-55 saturate-50', f.status === 'sold' && 'opacity-50 grayscale')} style={{ height: cm(h) }} />
                </span>
                <span className={clsx('block border-t-3 px-1 pt-2 text-[14px] font-bold leading-tight', picked === f.id ? 'border-obi' : 'border-line2')}>{displayName(f)}</span>
                <span className="num block text-[13px] text-ink2">{f.height ? `${f.height}cm` : `약 ${h}cm`}</span>
              </button>
            </li>
          );
        })}
        <li aria-hidden className="grow-[999]"><span className="block border-b-3 border-line2" style={{ height: 'calc(var(--gh) + 23px)', background: ruler }} /></li>
      </ul>
    </div>
  );
}
