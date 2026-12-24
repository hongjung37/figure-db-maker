import { clsx } from 'clsx';
import { displayName, figureImage, isCutout, type Figure } from '@/lib/domain';

/** 피규어 그림. 일러스트와 누끼는 바닥에 세우고, 배경이 있는 사진은 액자처럼 둔다. */
export function FigureArt({ figure, className, shadow = true }: { figure: Pick<Figure, 'image' | 'art' | 'category' | 'name' | 'character'>; className?: string; shadow?: boolean }) {
  const cut = isCutout(figure);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={figureImage(figure)} alt={displayName(figure)} draggable={false} loading="lazy" decoding="async" className={clsx('select-none', cut ? 'object-contain object-bottom' : 'photo-frame object-cover', cut && shadow && 'fig-shadow', className)} />
  );
}
