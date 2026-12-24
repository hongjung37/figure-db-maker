'use client';
import { clsx } from 'clsx';
import { LayoutGrid, ListMusic, Lock, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { assignCovers, picturesFirst } from '@/lib/cover';
import { CATEGORY_LABEL, dateLabel, displayName, won } from '@/lib/domain';
import { searchScore } from '@/lib/text';
import type { PublicFigure, SharePayload } from '@/server/shares';
import { ThemeButton } from '../AppShell';
import { cabinetSize, CabinetView } from '../CabinetView';
import { Covers, Setlist } from '../collection/Gallery';
import { Cover } from '../Cover';
import { Facts } from '../Inspector';
import { IconButton, Segmented, Stars, StatusBadge } from '../ui';

/** 저장 버튼도, 저장 API를 부르는 코드도 없는 구경용 화면. 왼쪽 재킷이 고른 피규어로 바뀐다. */
export function ShareView({ data }: { data: SharePayload }) {
  const { config, figures, cabinets } = data;
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [view, setView] = useState<'list' | 'cover'>('list');
  const side = useRef<HTMLDivElement>(null);
  const map = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  const tones = useMemo(() => assignCovers(figures.map((f) => f.series)), [figures]);
  const tone = (s: string) => tones.get(s) ?? 0;
  // 작품끼리 모은다. 많이 모은 작품이 먼저다
  const sorted = useMemo(() => {
    const n = new Map<string, number>();
    for (const f of figures) n.set(f.series, (n.get(f.series) ?? 0) + 1);
    return [...figures].sort((a, b) => Number(!a.series) - Number(!b.series) || n.get(b.series)! - n.get(a.series)! || a.series.localeCompare(b.series, 'ko'));
  }, [figures]);
  const list = q.trim() ? sorted.filter((f) => searchScore(q, [f.character, f.name, f.series, f.manufacturer]) > 0) : sorted;
  const total = figures.reduce((n, f) => n + (f.estimate ?? f.price ?? 0), 0);
  const works = new Set(figures.map((f) => f.series).filter(Boolean)).size;
  const now = open ? map.get(open) : undefined;
  const pick = (id: string) => setOpen(id);
  // 휴대폰에서는 재킷이 목록 위에 있으므로 고르면 그리로 올라간다
  useEffect(() => { if (open && !matchMedia('(min-width: 64rem)').matches) side.current?.scrollIntoView({ block: 'start' }); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <main className="mx-auto max-w-[max(1360px,90vw)] px-4 pb-20 lg:px-8">
      <div className="flex h-14 items-center justify-between text-[13.5px] text-ink2"><span className="flex items-center gap-1.5"><Lock size={14} aria-hidden />읽기 전용</span><ThemeButton /></div>
      <div className="gap-x-14 lg:grid lg:grid-cols-[minmax(300px,min(30vw,560px))_minmax(0,1fr)]">
        <div ref={side} className="scroll-mt-3 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-48px)] lg:self-start lg:overflow-y-auto lg:pb-4">
          {now ? <Now figure={now} tone={tone(now.series)} onClose={() => setOpen(null)} /> : <Jacket figures={sorted} tone={tone} />}
          <header className={now ? 'max-lg:hidden border-t border-line pt-5 mt-6' : 'mt-6'}>
            <h1 className={clsx('font-extrabold leading-[1.1]', now ? 'text-[22px]' : 'text-[clamp(32px,3.6vw,64px)]')}>{config.title}</h1>
            {config.message && <p className="mt-2.5 max-w-[46ch] whitespace-pre-line text-[15.5px] leading-relaxed text-ink2">{config.message}</p>}
            <p className="num mt-3 flex flex-wrap gap-x-5 gap-y-1 text-ink2"><span>피규어 <b className="text-ink">{figures.length}</b></span><span>작품 <b className="text-ink">{works}</b></span>{!config.hidePrices && <span>추정가 합계 <b className="text-ink">{won(total)}</b></span>}</p>
          </header>
        </div>
        <div className="mt-9 min-w-0 lg:mt-0">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <div className="relative min-w-[180px] flex-1 sm:max-w-[300px]">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
              <input aria-label="피규어 찾기" className="field pl-9!" placeholder="이름, 작품, 초성" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <span className="ml-auto"><Segmented label="보기 방식" value={view} onChange={setView} options={[{ value: 'list', label: '목록', icon: ListMusic }, { value: 'cover', label: '재킷', icon: LayoutGrid }]} /></span>
          </div>
          {!list.length ? <p className="py-16 text-center text-ink2">{q ? '찾은 피규어가 없습니다' : '아직 보여 줄 피규어가 없습니다'}</p>
            : view === 'list' ? <Setlist list={list} tone={tone} picked={open ?? undefined} onOpen={pick} grouped prices={!config.hidePrices} />
            : <Covers list={list} tone={tone} picked={open ?? undefined} onOpen={pick} />}
          {cabinets.length > 0 && (
            <section className="mt-16">
              <h2 className="text-[20px]">진열장</h2>
              <div className="-mx-4 overflow-x-auto px-4 pb-9 pt-5">
                <div className="flex items-end gap-[3.5%]">
                  {cabinets.map((c) => {
                    const z = cabinetSize(c);
                    return <div key={c.id} style={{ flex: `${z.w} 1 0`, minWidth: z.w * 4, maxWidth: z.w * 9 }}><CabinetView cabinet={c} figures={map} selected={open} onPick={(id, e) => e.type === 'click' && map.has(id) && pick(id)} /><p className="mt-4 text-[14px] font-bold">{c.name}</p></div>;
                  })}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

/** 아무것도 고르지 않았을 때의 재킷. 작품이 다른 넷을 골라 한 장으로 붙인다 */
function Jacket({ figures, tone }: { figures: PublicFigure[]; tone: (s: string) => number }) {
  const seen = new Set<string>();
  const all = picturesFirst(figures);
  const first = all.filter((f) => !seen.has(f.series) && seen.add(f.series));
  const four = [...first, ...all.filter((f) => !first.includes(f))].slice(0, 4);
  if (!four.length) return null;
  return (
    <div className={clsx('grid shadow-[0_18px_40px_-20px_rgb(0_0_0/.6)]', four.length > 1 && 'grid-cols-2')}>
      {(four.length === 4 ? four : four.slice(0, four.length > 1 ? 2 : 1)).map((f) => <Cover key={f.id} figure={f} tone={tone(f.series)} title={false} />)}
    </div>
  );
}

function Now({ figure: f, tone, onClose }: { figure: PublicFigure; tone: number; onClose: () => void }) {
  const name = displayName(f);
  return (
    <section aria-label="고른 피규어" aria-live="polite">
      <Cover figure={f} tone={tone} />
      <div className="mt-4 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex min-h-6 items-center gap-3"><StatusBadge status={f.status} /><Stars value={f.rating} /></p>
          <h2 className="text-[clamp(26px,2.4vw,40px)] font-extrabold leading-tight">{name}</h2>
          {f.name !== name && <p className="text-[15px] text-ink2">{f.name}</p>}
        </div>
        <IconButton label="닫기" icon={X} onClick={onClose} />
      </div>
      <div className="mt-5"><Facts rows={[
        ['작품', f.series], ['제조사', f.manufacturer], ['분류', CATEGORY_LABEL[f.category]], ['스케일', f.scale],
        ['높이', f.height != null && `${f.height}cm`], ['발매일', f.releaseDate && dateLabel(f.releaseDate)],
        ['구매가', f.price != null && won(f.price)], ['추정가', f.estimate != null && won(f.estimate)],
      ]} /></div>
    </section>
  );
}
