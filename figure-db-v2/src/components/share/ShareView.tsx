'use client';
import { Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABEL, dateLabel, displayName, won } from '@/lib/domain';
import { searchScore } from '@/lib/text';
import type { PublicFigure, SharePayload } from '@/server/shares';
import { ThemeButton } from '../AppShell';
import { cabinetSize, CabinetView } from '../CabinetView';
import { GalleryShelf } from '../collection/Gallery';
import { FigureArt } from '../FigureArt';
import { Modal, Stars, StatusBadge } from '../ui';

/** 저장 버튼도, 저장 API를 부르는 코드도 없는 구경용 화면 */
export function ShareView({ data }: { data: SharePayload }) {
  const { config, figures, cabinets } = data;
  const [open, setOpen] = useState<PublicFigure | null>(null);
  const [q, setQ] = useState('');
  const map = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  const list = q.trim() ? figures.filter((f) => searchScore(q, [f.character, f.name, f.series, f.manufacturer]) > 0) : figures;
  const total = figures.reduce((n, f) => n + (f.estimate ?? f.price ?? 0), 0);
  return (
    <main className="mx-auto max-w-[1280px] px-4 pb-20 pt-8 lg:px-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[clamp(30px,5vw,46px)]">{config.title}</h1>
          {config.message && <p className="mt-2 max-w-[60ch] whitespace-pre-line text-[16.5px] text-ink2">{config.message}</p>}
          <p className="num mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-ink2"><span>피규어 {figures.length}개</span><span>작품 {new Set(figures.map((f) => f.series).filter(Boolean)).size}개</span>{!config.hidePrices && <span>추정가 합계 {won(total)}</span>}<span className="flex items-center gap-1"><Lock size={14} aria-hidden />읽기 전용</span></p>
        </div>
        <ThemeButton />
      </header>
      {cabinets.length > 0 && (
        <section aria-label="진열장" className="-mx-4 mt-10 overflow-x-auto px-4 pb-9">
          <div className="flex items-end gap-[3.5%]">
            {cabinets.map((c) => {
              const z = cabinetSize(c);
              return <div key={c.id} style={{ flex: `${z.w} 1 0`, minWidth: z.w * 4, maxWidth: z.w * 9 }}><CabinetView cabinet={c} figures={map} onPick={(id, e) => e.type === 'click' && setOpen(map.get(id) ?? null)} /><p className="mt-5 text-[14px] font-semibold text-ink2">{c.name}</p></div>;
            })}
          </div>
        </section>
      )}
      <section className="mt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h2 className="text-[24px]">전체 피규어</h2><input aria-label="피규어 찾기" className="field w-60!" placeholder="이름, 작품, 초성" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {list.length ? <GalleryShelf list={list} real={false} dupIds={new Set()} onOpen={(id) => setOpen(map.get(id) ?? null)} /> : <p className="py-10 text-center text-ink2">{q ? '찾은 피규어가 없습니다' : '아직 보여 줄 피규어가 없습니다'}</p>}
      </section>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? displayName(open) : ''} width={620}>
        {open && (
          <div className="flex flex-col gap-6 p-6 sm:flex-row">
            <div className="flex h-72 items-end justify-center rounded-ctl bg-wall p-5 sm:w-52 sm:shrink-0"><FigureArt figure={open} className="h-full w-full" /></div>
            <div className="min-w-0 flex-1">
              <p className="text-[17px] font-semibold">{open.name}</p>
              <div className="mt-1 flex items-center gap-3"><StatusBadge status={open.status} /><Stars value={open.rating} /></div>
              <dl className="mt-4 divide-y divide-line border-y border-line text-[14.5px]">
                {[['작품', open.series], ['제조사', open.manufacturer], ['분류', CATEGORY_LABEL[open.category]], ['스케일', open.scale], ['크기', open.height ? `높이 ${open.height}cm` : ''], ['발매일', open.releaseDate ? dateLabel(open.releaseDate) : ''], ['구매가', open.price != null ? won(open.price) : ''], ['추정가', open.estimate != null ? won(open.estimate) : '']].filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-ink2">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>)}
              </dl>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}
