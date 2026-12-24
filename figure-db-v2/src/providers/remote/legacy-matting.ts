import sharp from 'sharp';
import type { MattingProvider } from '../types';
import { checkV1, LegacyError, sendImage } from './v1';

const PATH = '/api/matting';
const MATTING_MS = 3 * 60_000;

export const legacyMatting: MattingProvider = {
  id: 'legacy-birefnet',
  name: 'BiRefNet (v1 서버)',
  about: '복잡한 배경 앞에서도 피규어만 남기는 AI 모델입니다. 이 컴퓨터에 v1 서버가 켜져 있어야 합니다.',
  check: () => checkV1(PATH),
  async cutout(image) {
    const res = await sendImage(PATH, image, { background: 'transparent' }, MATTING_MS, '배경을 지우다');
    const png = Buffer.from(await res.arrayBuffer());
    let alpha: { max: number };
    try {
      alpha = (await sharp(png).ensureAlpha().extractChannel('alpha').stats()).channels[0];
    } catch {
      throw new LegacyError('v1 서버의 응답을 읽지 못했습니다');
    }
    // 피규어를 못 찾으면 전부 투명한 그림이 온다. 그대로 저장하면 빈 사진이 된다.
    if (alpha.max < 128) throw new LegacyError('사진에서 피규어를 찾지 못했습니다');
    const out = await sharp(png).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height };
  },
};
