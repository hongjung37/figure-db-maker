import type { VisionBox, VisionEvent, VisionProvider } from '../types';
import { checkV1, LegacyError, sendImage } from './v1';

const PATH = '/api/detect';
/** 처음 한 번은 모델을 메모리에 올리느라 오래 걸린다 */
const DETECT_MS = 4 * 60_000;

interface Detected {
  width: number;
  height: number;
  boxes: { box: number[]; score: number; printed?: boolean | null }[];
}

/** v1은 [x1, y1, x2, y2] 정수로 준다. 크기가 다르면 맞추고, 깨진 값은 버린다. */
export function toBoxes(found: Detected | null, size: { width: number; height: number }): VisionBox[] {
  if (!found || !(found.width > 0 && found.height > 0) || !Array.isArray(found.boxes)) throw new LegacyError('v1 서버의 응답을 읽지 못했습니다');
  const kx = size.width / found.width;
  const ky = size.height / found.height;
  return found.boxes.flatMap(({ box, score, printed }) => {
    if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return [];
    const [x1, y1, x2, y2] = box;
    if (x2 - x1 < 1 || y2 - y1 < 1) return [];
    const confidence = Number.isFinite(score) ? Math.max(0, Math.min(1, score)) : 0;
    return [{ x: Math.round(x1 * kx), y: Math.round(y1 * ky), w: Math.round((x2 - x1) * kx), h: Math.round((y2 - y1) * ky), label: '', confidence, ...(printed ? { printed } : {}) }];
  });
}

export const legacyDino: VisionProvider = {
  id: 'legacy-grounding-dino',
  name: 'Grounding DINO (v1 서버)',
  about: '포스터 앞에 여럿이 겹쳐 선 사진에 맞는 AI 모델입니다. 포스터 속 그림은 대부분 걸러 냅니다. 이 컴퓨터에 v1 서버가 켜져 있어야 합니다.',
  stages: [
    { key: 'send', label: 'v1 서버에서 찾기' },
    { key: 'box', label: '결과 정리' },
  ],
  check: () => checkV1(PATH),
  async *detect(image, size): AsyncGenerator<VisionEvent> {
    yield { type: 'stage', key: 'send' };
    const res = await sendImage(PATH, image, { check_printed: 'true' }, DETECT_MS, '탐지하다');
    const found = (await res.json().catch(() => null)) as Detected | null;
    yield { type: 'stage', key: 'box' };
    yield { type: 'done', boxes: toBoxes(found, size) };
  },
};
