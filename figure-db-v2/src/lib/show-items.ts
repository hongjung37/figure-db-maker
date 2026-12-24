import { artSize } from './art';
import { displayName, figureImage, isCutout, type Figure } from './domain';
import { dimsOf } from './planner';
import type { ShowItem } from './showcase';

export function toShowItem(f: Pick<Figure, 'id' | 'image' | 'imageW' | 'imageH' | 'art' | 'category' | 'name' | 'character' | 'width' | 'height' | 'depth'>): ShowItem {
  const s = f.image && f.imageW && f.imageH ? { w: f.imageW, h: f.imageH } : f.art ? artSize(f.art) : null;
  const d = dimsOf(f);
  return { id: f.id, href: figureImage(f), aspect: s ? s.w / s.h : d.w / d.h, height: d.h, name: displayName(f), photo: !isCutout(f) };
}
