'use client';
import { clsx } from 'clsx';
import { Copy } from 'lucide-react';
import { useUi } from '@/client/ui-state';
import { displayName, isCutout, won, type FigureView } from '@/lib/domain';
import { artSize } from '@/lib/art';
import { dimsOf } from '@/lib/planner';
import { FigureArt } from '../FigureArt';
import { Stars, StatusBadge } from '../ui';

/** 피규어가 서는 칸의 높이. 넓은 화면에서는 선반 줄 수를 늘리는 대신 피규어를 키운다. */
const SHELF = { '--gh': 'clamp(236px, 12.5vw, 440px)', '--shelf-y': 'calc(var(--gh) + 16px)' } as React.CSSProperties;
const gh = (k: number) => `calc(var(--gh) * ${k.toFixed(4)})`;

type Item = Pick<FigureView, 'id' | 'name' | 'character' | 'series' | 'category' | 'status' | 'price' | 'rating' | 'art' | 'image' | 'imageW' | 'imageH' | 'height' | 'width' | 'depth'>;

function aspect(f: Item): number {
  if (f.image && f.imageW && f.imageH) return f.imageW / f.imageH;
  const s = f.art ? artSize(f.art) : null;
  if (s) return s.w / s.h;
  return f.category === 'sd' ? 0.55 : f.category === 'kit' || f.category === 'action' ? 0.59 : f.category === 'goods' || f.category === 'etc' ? 0.84 : 0.38;
}

/** 카드를 상자에 가두지 않고 유리 선반 위에 나란히 세운다. 칸들이 맞붙어 선반이 한 줄로 이어진다. */
export function Gallery(p: { list: FigureView[]; real: boolean; dupIds: Set<string> }) {
  const { openFigure } = useUi();
  return <GalleryShelf {...p} onOpen={openFigure} />;
}

export function GalleryShelf({ list, real, dupIds, onOpen }: { list: Item[]; real: boolean; dupIds: Set<string>; onOpen: (id: string) => void }) {
  const tallest = Math.max(1, ...list.map((f) => dimsOf(f).h));
  return (
    <ul className="flex flex-wrap" style={SHELF}>
      {list.map((f) => {
        const h = real ? Math.max(0.076, dimsOf(f).h / tallest) : f.category === 'sd' ? 0.8 : 1;
        const a = aspect(f);
        // 지나치게 넓은 사진은 폭에 맞춰 줄이되 비율은 지킨다
        const w = Math.min(1.4, h * a);
        return (
          <li key={f.id} className="shelf-line mb-9 grow" style={{ flexBasis: `max(158px, ${gh(w)} + 36px)`, maxWidth: gh(1.78) }}>
            <button type="button" onClick={() => onOpen(f.id)} className="group flex h-full w-full flex-col justify-start text-center">
              <span className="relative flex items-end justify-center" style={{ height: 'var(--shelf-y)' }}>
                <span className="relative block transition-transform duration-200 ease-out group-hover:-translate-y-1.5" style={{ width: gh(w), height: gh(w / a) }}>
                  <FigureArt figure={f} className={clsx('size-full', f.status === 'wish' && isCutout(f) && 'opacity-60 saturate-50', f.status === 'sold' && 'opacity-45 grayscale')} />
                </span>
              </span>
              <span className="block px-3 pb-2 pt-[19px]">
                <span className="block font-display text-[17px] font-semibold leading-snug wide:text-[19px]">{displayName(f)}</span>
                <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-ink2">{f.name !== displayName(f) ? f.name : f.series}</span>
                <span className="num mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[13px]">
                  <StatusBadge status={f.status} />
                  {f.price != null && <span className="text-ink2">{won(f.price)}</span>}
                  {real && f.height && <span className="text-ink2">{f.height}cm</span>}
                  {dupIds.has(f.id) && <span className="inline-flex items-center gap-1 font-semibold text-amber"><Copy size={12} aria-hidden />중복</span>}
                </span>
                {f.rating ? <span className="mt-1 flex justify-center"><Stars value={f.rating} /></span> : null}
              </span>
            </button>
          </li>
        );
      })}
      {/* 마지막 줄의 남은 자리에도 빈 선반을 잇는다 */}
      <li aria-hidden className="shelf-line mb-9 h-[calc(var(--shelf-y)+8px)] grow-[999]" />
    </ul>
  );
}
