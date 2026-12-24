'use client';
import { clsx } from 'clsx';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { displayName, type Cabinet, type Figure, type Finish } from '@/lib/domain';
import { dimsOf, liftOf, type Issue } from '@/lib/planner';
import { FigureArt } from './FigureArt';

/** 선반 판 두께와 틀 두께(cm). 화면 비율 계산에 함께 쓴다. */
export const BOARD = 1.3;
export const FRAME = 1.8;

const FRAME_COLOR: Record<Finish, string> = { glass: '#39443f', white: '#e6e8e5', wood: '#a87645', black: '#1c1f1e' };
const BOARD_COLOR: Record<Finish, string> = { glass: 'linear-gradient(#e9f7f2, #9fc9bd 45%, #7faea1)', white: 'linear-gradient(#ffffff, #dfe3e0)', wood: 'linear-gradient(#d3a571, #a87645)', black: 'linear-gradient(#4a504e, #252928)' };

export const cabinetSize = (c: Pick<Cabinet, 'width' | 'tiers'>) => ({ w: c.width + FRAME * 2, h: c.tiers.reduce((n, t) => n + t.height + BOARD, 0) + FRAME * 2 });

type Fig = Pick<Figure, 'id' | 'image' | 'art' | 'category' | 'name' | 'character' | 'width' | 'height' | 'depth'>;

/** 진열장을 실제 cm 비율로 그린다. 폭에 맞춰 늘고 줄며, 모든 위치는 %라서 크기와 무관하다. */
export function CabinetView({ cabinet, figures, issues, selected, hidden, onPick, tierProps, children, lampKey }: {
  cabinet: Cabinet;
  figures: Map<string, Fig>;
  issues?: Map<string, Issue[]>;
  selected?: string | null;
  /** 끌고 있는 피규어는 원래 자리에서 흐리게 보인다 */
  hidden?: string | null;
  onPick?: (id: string, e: React.PointerEvent | React.MouseEvent) => void;
  tierProps?: (tierId: string) => { className?: string; overlay?: ReactNode };
  children?: ReactNode;
  lampKey?: string;
}) {
  const size = cabinetSize(cabinet);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  let y = FRAME;
  return (
    <div className="relative w-full" style={{ aspectRatio: `${size.w} / ${size.h}`, background: FRAME_COLOR[cabinet.finish], borderRadius: 3, boxShadow: '0 1px 0 rgb(255 255 255 / .25) inset, 0 22px 44px -18px rgb(var(--shade) / .5), 0 4px 10px rgb(var(--shade) / .16)' }}>
      {cabinet.tiers.map((t, ti) => {
        const top = y;
        y += t.height + BOARD;
        const extra = tierProps?.(t.id);
        const here = cabinet.placements.filter((p) => p.tierId === t.id && figures.has(p.figureId)).sort((a, b) => b.z - a.z);
        return (
          <div key={t.id} data-tier={t.id} className={clsx('absolute', extra?.className)} style={{ left: pct(FRAME, size.w), width: pct(cabinet.width, size.w), top: pct(top, size.h), height: pct(t.height, size.h) }}>
            <div className="absolute inset-0 overflow-hidden" style={{ background: 'linear-gradient(var(--case), var(--case2))' }}>
              <div key={lampKey} className="lamp absolute inset-0" style={{ background: 'radial-gradient(80% 95% at 50% 0%, var(--glow), transparent 72%)', animationDelay: `${ti * 90}ms` }} />
              <div className="absolute inset-x-0 bottom-0" style={{ height: pct(3.6, t.height), background: 'linear-gradient(var(--floor), color-mix(in srgb, var(--floor), var(--case) 45%))' }} />
            </div>
            {Array.from({ length: t.cells - 1 }, (_, i) => (
              <div key={i} className="absolute inset-y-0" style={{ left: `calc(${((i + 1) / t.cells) * 100}% - 2px)`, width: 4, background: 'linear-gradient(90deg, #ffffff99, var(--edge))' }} />
            ))}
            {extra?.overlay}
            {here.map((p) => {
              const f = figures.get(p.figureId)!;
              const d = dimsOf(f);
              const bad = issues?.get(f.id)?.filter((i) => i.severity === 'error') ?? [];
              const depth = Math.max(0, Math.min(1, p.z / Math.max(1, cabinet.depth - d.d)));
              const lift = liftOf(t.height, d.h, depth);
              // 층보다 큰 피규어는 천장에서 잘라 그린다. 위층이나 화면 밖을 덮지 않고, 안 들어간다는 것도 바로 보인다.
              const tall = d.h > t.height - lift;
              const Tag = onPick ? 'button' : 'div';
              return (
                <Tag
                  key={f.id}
                  {...(onPick ? { type: 'button' as const, onPointerDown: (e: React.PointerEvent) => onPick(f.id, e), onClick: (e: React.MouseEvent) => onPick(f.id, e), title: displayName(f) } : {})}
                  data-figure={f.id}
                  className={clsx('group absolute block touch-none transition-[opacity,filter] duration-150', hidden === f.id && 'opacity-25', selected === f.id && 'outline-2 outline-offset-2 outline-glassmark')}
                  style={{ left: pct(p.x, cabinet.width), width: pct(d.w, cabinet.width), height: pct(tall ? t.height - lift : d.h, t.height), bottom: pct(lift, t.height), zIndex: 10 + Math.round((1 - depth) * 20) }}
                >
                  <span className="absolute -bottom-[2.5%] left-[8%] h-[7%] w-[96%] rounded-[50%] bg-black/25 blur-[5px]" aria-hidden />
                  <span className={clsx('relative block size-full', tall && 'overflow-hidden')}>
                    <span className="absolute inset-x-0 bottom-0 block" style={{ height: tall ? pct(d.h, t.height - lift) : '100%' }}>
                      <FigureArt figure={f} shadow={false} className={clsx('size-full transition-transform duration-200 ease-out', onPick && !tall && 'group-hover:-translate-y-[2%]')} />
                    </span>
                  </span>
                  {bad.length > 0 && (
                    <span className="absolute left-1/2 top-0 z-10 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-[3px] bg-[#b92f2d] px-1.5 py-0.5 text-[11.5px] font-bold text-white shadow" role="status">
                      <TriangleAlert size={12} aria-hidden />
                      {bad.every((i) => i.kind === 'overlap') ? '겹침' : bad.find((i) => i.kind !== 'overlap')!.text}
                    </span>
                  )}
                </Tag>
              );
            })}
            <div className="absolute inset-x-[-0.6%]" style={{ top: '100%', height: pct(BOARD, t.height), background: BOARD_COLOR[cabinet.finish], boxShadow: '0 5px 9px rgb(0 0 0 / .16)' }} />
          </div>
        );
      })}
      {cabinet.finish === 'glass' && <div className="pointer-events-none absolute inset-0 z-40" style={{ background: 'linear-gradient(118deg, rgb(255 255 255 / .1) 0 12%, transparent 24% 60%, rgb(255 255 255 / .055) 66% 71%, transparent 77%)' }} />}
      {children}
    </div>
  );
}
