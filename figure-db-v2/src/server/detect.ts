import { pickVision, visionProviders } from '@/providers';
import type { VisionEvent, VisionProvider, VisionStage } from '@/providers/types';

export type DetectEvent = VisionEvent | { type: 'start'; provider: string; stages: VisionStage[] } | { type: 'fallback'; reason: string };

/**
 * 고른 탐지기로 찾고, 못 쓰는 상태거나 도중에 실패하면 이유를 알린 뒤 기본 탐지기로 이어서 찾는다.
 * 기본 탐지기까지 실패하면 던진다.
 */
export async function* detectWithFallback(id: string, image: Buffer, size: { width: number; height: number }, chosen: VisionProvider = pickVision(id), base: VisionProvider = visionProviders[0]): AsyncGenerator<DetectEvent> {
  if (chosen !== base) {
    let reason: string;
    try {
      const s = chosen.check ? await chosen.check() : { ok: true as const };
      if (s.ok) {
        yield { type: 'start', provider: chosen.name, stages: chosen.stages };
        yield* chosen.detect(image, size);
        return;
      }
      reason = s.reason;
    } catch (e) {
      console.error(e);
      reason = e instanceof Error ? e.message : `${chosen.name} 탐지에 실패했습니다`;
    }
    yield { type: 'fallback', reason };
  }
  yield { type: 'start', provider: base.name, stages: base.stages };
  yield* base.detect(image, size);
}
