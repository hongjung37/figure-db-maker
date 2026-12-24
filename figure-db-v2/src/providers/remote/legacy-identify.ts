import { toHit } from '@/lib/identify';
import type { IdentifyProvider } from '../types';
import { checkV1, identifyKeys, LegacyError, sendImage } from './v1';

const PATH = '/api/identify';
const IDENTIFY_MS = 2 * 60_000;

/** 사진이 v1을 거쳐 외부 회사로 나가고 요금이 들 수 있다. 버튼을 눌렀을 때만 부르고, 실패해도 다시 부르지 않는다. */
const viaV1 = (key: 'gemini' | 'serpapi', id: string, name: string, about: string): IdentifyProvider => ({
  id,
  name,
  about,
  async check() {
    const s = await checkV1(PATH);
    if (!s.ok) return s;
    const keys = await identifyKeys().catch((): string[] => []);
    return keys.includes(key) ? { ok: true } : { ok: false, reason: `v1의 .env에 ${key === 'gemini' ? 'GEMINI_API_KEY' : 'SERPAPI_API_KEY'}가 없습니다` };
  },
  async identify(image, limit) {
    const res = await sendImage(PATH, image, { provider: key, top_k: String(limit) }, IDENTIFY_MS, '제품을 찾다');
    const body = (await res.json().catch(() => null)) as { candidates?: unknown } | null;
    if (!Array.isArray(body?.candidates)) throw new LegacyError('v1 서버의 응답을 읽지 못했습니다');
    return body.candidates.flatMap((c) => toHit(c) ?? []).slice(0, limit);
  },
});

export const legacyGemini = viaV1('gemini', 'legacy-gemini', 'Gemini 검색 (v1 서버)', '자른 사진을 Google에 보내 제품명, 캐릭터, 작품을 찾습니다. v1에 넣어 둔 Gemini 키로 요금이 나갈 수 있습니다.');
export const legacyLens = viaV1('serpapi', 'legacy-lens', 'Google Lens (v1 서버)', '자른 사진을 SerpAPI에 보내 비슷한 상품 페이지를 찾습니다. v1에 넣어 둔 SerpAPI 키의 검색 횟수를 씁니다.');
