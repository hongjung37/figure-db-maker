import sharp from 'sharp';
import { detectContours, edgeMap } from '@/lib/vision/contour';
import type { VisionEvent, VisionProvider } from '../types';

/** 분석용 축소본의 긴 변. 크게 잡아도 정확도 차이는 거의 없고 느려지기만 한다. */
const WORK = 480;
/** 단계 표시가 눈에 들어올 최소 시간 */
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const localVision: VisionProvider = {
  id: 'local-contour',
  name: '로컬 윤곽 분석',
  about: '모델 없이 윤곽만 따라 나눕니다. 배경이 단순하고 피규어 사이가 떨어진 사진에 맞습니다.',
  stages: [
    { key: 'load', label: '사진 준비' },
    { key: 'edge', label: '윤곽 찾기' },
    { key: 'shelf', label: '선반과 배경 걷어내기' },
    { key: 'box', label: '피규어별로 나누기' },
  ],
  async *detect(image, size): AsyncGenerator<VisionEvent> {
    yield { type: 'stage', key: 'load' };
    const { data, info } = await sharp(image).resize({ width: WORK, height: WORK, fit: 'inside', withoutEnlargement: true }).blur(0.6).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    await pause(250);
    yield { type: 'stage', key: 'edge' };
    const raw = { data, width: info.width, height: info.height };
    const edges = edgeMap(raw);
    await pause(350);
    yield { type: 'stage', key: 'shelf' };
    const found = detectContours(raw, edges);
    await pause(350);
    yield { type: 'stage', key: 'box' };
    const kx = size.width / info.width;
    const ky = size.height / info.height;
    await pause(250);
    yield {
      type: 'done',
      boxes: found.map((b) => ({ x: Math.round(b.x * kx), y: Math.round(b.y * ky), w: Math.round(b.w * kx), h: Math.round(b.h * ky), label: '', confidence: b.confidence })),
    };
  },
};
