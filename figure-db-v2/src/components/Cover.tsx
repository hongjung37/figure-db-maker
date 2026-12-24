import { clsx } from 'clsx';
import { coverFit, hasPicture, obiOf } from '@/lib/cover';
import { displayName, figureImage, type Figure } from '@/lib/domain';
import { letteringOf } from '@/lib/lettering';

export type CoverOf = Pick<Figure, 'image' | 'imageW' | 'imageH' | 'art' | 'category' | 'name' | 'character' | 'series'> & Partial<Pick<Figure, 'id' | 'status' | 'manufacturer' | 'scale'>>;

/**
 * 피규어 한 점의 재킷. 폭은 부모가 정하고 언제나 정사각이다.
 * 사진도 그림도 없으면 이름을 크게 앉힌 글자 표지로 그린다. 작은 자리에서는 띠지가 색으로만 남고 이름은 첫 글자만 남는다.
 * title을 끄면 그림 뒤의 큰 이름을 뺀다. behind는 겹쳐 세운 뒤쪽 재킷으로, 가장자리만 보이므로 글자를 모두 뺀다.
 */
export function Cover({ figure: f, tone = 0, title = true, behind, src, className }: { figure: CoverOf; tone?: number; title?: boolean; behind?: boolean; src?: string; className?: string }) {
  const name = displayName(f);
  const letters = !src && !hasPicture(f) && !!name.trim();
  const fit = src ? { kind: 'photo' as const } : coverFit(f);
  const obi = obiOf(f.series || name);
  const faded = f.status === 'wish' ? 'opacity-55 saturate-50' : f.status === 'sold' ? 'opacity-55 grayscale' : '';
  return (
    <span className={clsx('cover', className)} style={{ '--sleeve': `var(--cover-${tone})`, '--band': `var(--band-${tone})` } as React.CSSProperties}>
      {letters ? <Letters figure={f} faded={faded} behind={behind} /> : (
        <>
          {title && !behind && fit.kind !== 'photo' && <span aria-hidden className="cover-title" style={{ '--fit': `min(44cqw, ${(88 / Math.max(1, name.length)).toFixed(1)}cqw)` } as React.CSSProperties}>{name}</span>}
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
        </>
      )}
      <span aria-hidden className="cover-obi">
        <span style={{ fontSize: `${obi.size}cqw`, '--gap': `${obi.gap}em` } as React.CSSProperties}>{obi.parts.map((p, i) => (p.kind === 'side' ? p.text : <span key={i} className={p.kind === 'up' ? 'obi-up' : 'obi-ko'}>{p.text}</span>))}</span>
      </span>
    </span>
  );
}

/** 글자 표지. 그림처럼 한 장으로 읽히게 이름만 알려 주고 안의 글자는 숨긴다 */
function Letters({ figure, faded, behind }: { figure: CoverOf; faded: string; behind?: boolean }) {
  const l = letteringOf(figure);
  // 되풀이한 이름은 재킷 밖으로 이어지고, 또렷한 하나는 맞춘 쪽 끝에 온다
  const echo = ` ${l.lines[0]}`.repeat(l.repeat);
  const row = (i: number) => {
    const name = i === l.row ? <b>{l.lines[0]}</b> : l.lines[0];
    return <span key={i} className="letters-tone relative block" style={l.shift && (i - l.row) % 2 ? { right: `-${l.shift}em` } : undefined}>{l.right ? <>{`${echo.trimStart()} `}{name}</> : <>{name}{echo}</>}</span>;
  };
  return (
    <span role="img" aria-label={displayName(figure)} className="letters" data-layout={l.layout} data-ground={l.ground} data-side={l.right ? 'right' : undefined}>
      {!behind && <span aria-hidden className={clsx('letters-full', faded)}>
        {l.layout === 'disc' && <span className="letters-disc" />}
        {l.layout === 'ghost' && <span className="letters-ghost">{l.ghost}</span>}
        <span className="letters-name" style={{ fontSize: `${l.size}cqw` }}>
          {l.layout === 'echo'
            ? Array.from({ length: l.rows }, (_, i) => row(i))
            : l.lines.map((t, i) => <span key={i} className="block">{t}</span>)}
        </span>
        {l.credit && <span className="letters-credit">{l.credit}</span>}
      </span>}
      {!behind && <span aria-hidden className={clsx('letters-mono', faded)} style={{ fontSize: l.mono.length > 1 ? '38cqw' : '50cqw' }}>{l.mono}</span>}
    </span>
  );
}
