export class ApiError extends Error {}

export async function api<T>(url: string, init?: Omit<RequestInit, 'body'> & { json?: unknown; body?: BodyInit }): Promise<T> {
  const { json, ...rest } = init ?? {};
  let res: Response;
  try {
    const body = json === undefined ? undefined : JSON.stringify(json);
    // 브라우저는 keepalive 본문이 64KB를 넘으면 보내지 않고 실패한다. 한글은 3바이트라 넉넉히 잡는다.
    if (body && body.length > 20_000) rest.keepalive = false;
    res = await fetch(url, body === undefined ? rest : { ...rest, body, headers: { 'Content-Type': 'application/json' } });
  } catch {
    throw new ApiError('서버에 연결할 수 없습니다. 터미널에서 Figure-DB가 켜져 있는지 확인해 주세요.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `요청을 처리하지 못했습니다 (${res.status})`);
  return data as T;
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 문제가 생겼습니다');
