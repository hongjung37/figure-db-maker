import type { Rect } from '@/lib/geometry';

/** 원본 해상도 그대로 잘라 캔버스에 그린다 */
export function drawCrop(canvas: HTMLCanvasElement, img: HTMLImageElement, r: Rect, maxSide?: number): void {
  const s = maxSide ? Math.min(1, maxSide / Math.max(r.w, r.h)) : 1;
  canvas.width = Math.max(1, Math.round(r.w * s));
  canvas.height = Math.max(1, Math.round(r.h * s));
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
}

export async function cropBlob(img: HTMLImageElement, r: Rect): Promise<Blob> {
  const c = document.createElement('canvas');
  drawCrop(c, img, r, 1400);
  // WebP 인코딩을 못 하는 브라우저는 자동으로 PNG를 돌려준다
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.92));
  if (!blob) throw new Error('이 영역을 이미지로 만들지 못했습니다');
  return blob;
}
