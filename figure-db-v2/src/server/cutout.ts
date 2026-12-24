import { mattingProviders, pickMatting } from '@/providers';
import type { MattingProvider } from '@/providers/types';

const PLAIN = '배경이 복잡해 피규어만 분리하지 못했습니다. 일반 크롭으로 저장해 주세요.';
export class CutoutError extends Error {}

/** 고른 방식으로 배경을 지우고, 못 쓰는 상태면 기본 방식으로 대신 지운다. note는 바뀐 이유다. */
export async function cutoutWithFallback(id: string, image: Buffer, chosen: MattingProvider = pickMatting(id), base: MattingProvider = mattingProviders[0]): Promise<{ data: Buffer; note: string }> {
  let note = '';
  if (chosen !== base) {
    try {
      const s = chosen.check ? await chosen.check() : { ok: true as const };
      if (s.ok) return { data: (await chosen.cutout(image)).data, note };
      note = s.reason;
    } catch (e) {
      console.error(e);
      note = e instanceof Error ? e.message : `${chosen.name} 처리에 실패했습니다`;
    }
  }
  try {
    return { data: (await base.cutout(image)).data, note };
  } catch {
    throw new CutoutError(note ? `${note}. 로컬 방식으로도 배경을 지우지 못했습니다. 일반 크롭으로 저장해 주세요.` : PLAIN);
  }
}
