import type { ProviderStatus } from '../types';

/** 기존 Figure-DB(v1) 서버. 다른 주소에서 돌리면 FIGURE_DB_V1_URL로 알려 준다. */
const base = () => (process.env.FIGURE_DB_V1_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const where = () => new URL(base()).host;

/** 사람이 읽을 이유가 담긴 오류. 화면에 그대로 보여 준다. */
export class LegacyError extends Error {}

/**
 * 그 주소에 있는 것이 정말 Figure-DB v1이고, 쓰려는 기능이 있는지 확인한다.
 * 같은 포트를 쓰는 엉뚱한 프로그램에 사진을 보내지 않기 위해서다.
 */
export async function checkV1(path: string): Promise<ProviderStatus> {
  let res: Response;
  try {
    res = await fetch(`${base()}/openapi.json`, { signal: AbortSignal.timeout(3000), cache: 'no-store' });
  } catch (e) {
    const slow = e instanceof Error && e.name === 'TimeoutError';
    return { ok: false, reason: slow ? `v1 서버(${where()})가 응답하지 않습니다` : `v1 서버(${where()})가 꺼져 있습니다`, start: true };
  }
  const doc = res.ok ? ((await res.json().catch(() => null)) as { info?: { title?: string }; paths?: Record<string, unknown> } | null) : null;
  if (!doc?.info?.title?.startsWith('Figure-DB')) return { ok: false, reason: `${where()}에서 Figure-DB v1이 아닌 다른 프로그램이 돌고 있습니다` };
  if (!doc.paths?.[path]) return { ok: false, reason: `v1 서버(${where()})가 예전 버전입니다. 껐다가 다시 켜 주세요`, start: true };
  return { ok: true };
}

/** v1에 식별용 키가 들어 있는지. 키 자체는 오지 않고 이름만 온다. */
export async function identifyKeys(): Promise<string[]> {
  const res = await fetch(`${base()}/api/capabilities`, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
  const v = (await res.json()) as { identify_providers?: unknown };
  return Array.isArray(v.identify_providers) ? v.identify_providers.filter((x): x is string => typeof x === 'string') : [];
}

/** 사진 한 장을 보내고 응답을 받는다. v1은 이 경로들에서 아무것도 저장하지 않는다. */
export async function sendImage(path: string, image: Buffer, fields: Record<string, string>, ms: number, what: string): Promise<Response> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(image)]), 'image');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, { method: 'POST', body: form, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    throw new LegacyError(e instanceof Error && e.name === 'TimeoutError' ? `v1 서버가 ${Math.round(ms / 60_000)}분 안에 답하지 않았습니다` : 'v1 서버와 연결이 끊겼습니다');
  }
  if (!res.ok) {
    // 왜 실패했는지는 터미널에만 남긴다. v1의 문구에는 외부 서비스의 응답이 섞여 있다.
    console.error(`v1 ${path} ${res.status}:`, (await res.text().catch(() => '')).slice(0, 500));
    throw new LegacyError(`v1 서버가 ${what} 실패했습니다 (${res.status})`);
  }
  return res;
}
