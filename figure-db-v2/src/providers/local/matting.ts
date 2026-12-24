import sharp from 'sharp';
import { floodMatte } from '@/lib/vision/contour';
import type { MattingProvider } from '../types';

export const localMatting: MattingProvider = {
  id: 'local-flood',
  name: '로컬 배경 지우기',
  about: '모델 없이 가장자리 색을 따라 지웁니다. 단색에 가까운 배경에만 맞습니다.',
  async cutout(image) {
    const { data, info } = await sharp(image).resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const alpha = floodMatte({ data, width: info.width, height: info.height });
    const kept = alpha.reduce((n, a) => n + (a ? 1 : 0), 0) / alpha.length;
    // 거의 다 지워졌거나 하나도 못 지웠으면 결과를 쓰지 않는다
    if (kept < 0.06 || kept > 0.985) throw new Error('배경이 복잡해 피규어와 구분하지 못했습니다.');
    const soft = await sharp(Buffer.from(alpha), { raw: { width: info.width, height: info.height, channels: 1 } }).blur(0.7).toColourspace('b-w').raw().toBuffer();
    const cut = await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } })
      .joinChannel(soft, { raw: { width: info.width, height: info.height, channels: 1 } })
      .png()
      .toBuffer();
    const out = await sharp(cut).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height };
  },
};
