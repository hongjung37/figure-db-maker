import { clsx } from 'clsx';
import { coverFit, obiOf } from '@/lib/cover';
import { displayName, figureImage, type Figure } from '@/lib/domain';

export type CoverOf = Pick<Figure, 'image' | 'imageW' | 'imageH' | 'art' | 'category' | 'name' | 'character' | 'series'> & Partial<Pick<Figure, 'status'>>;

/**
 * 피규어 한 점의 재킷. 폭은 부모가 정하고 언제나 정사각이다.
 * 작은 자리에서는 띠지가 색으로만 남는다. title을 끄면 뒤의 큰 이름을 뺀다.
 */
export function Cover({ figure: f, tone = 0, title = true, src, className }: { figure: CoverOf; tone?: number; title?: boolean; src?: string; className?: string }) {
  const fit = src ? { kind: 'photo' as const } : coverFit(f);
  const name = displayName(f);
  const obi = obiOf(f.series || name);
  const faded = f.status === 'wish' ? 'opacity-55 saturate-50' : f.status === 'sold' ? 'opacity-55 grayscale' : '';
  return (
    <span className={clsx('cover', className)} style={{ '--sleeve': `var(--cover-${tone})`, '--band': `var(--band-${tone})` } as React.CSSProperties}>
      {title && fit.kind !== 'photo' && <span aria-hidden className="cover-title" style={{ '--fit': `min(44cqw, ${(88 / Math.max(1, name.length)).toFixed(1)}cqw)` } as React.CSSProperties}>{name}</span>}
      <span className="absolute inset-y-0 left-[12%] right-0 block overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src ?? figureImage(f)}
          alt={name}
          draggable={false}
          loading="lazy"
          decoding="async"
          className={clsx('absolute select-none', faded, fit.kind === 'photo' ? 'size-full object-cover object-[50%_18%]' : 'left-1/2 w-auto max-w-none -translate-x-1/2 drop-shadow-[0_3px_5px_rgb(0_0_0/.35)]', fit.kind === 'bust' && 'top-[8%]', fit.kind === 'whole' && 'bottom-[5%]')}
          style={fit.kind === 'photo' ? undefined : { height: `${fit.h * 100}%` }}
        />
      </span>
      <span aria-hidden className="cover-obi">
        <span style={{ fontSize: `${obi.size}cqw`, '--gap': `${obi.gap}em` } as React.CSSProperties}>{obi.parts.map((p, i) => (p.kind === 'side' ? p.text : <span key={i} className={p.kind === 'up' ? 'obi-up' : 'obi-ko'}>{p.text}</span>))}</span>
      </span>
    </span>
  );
}
