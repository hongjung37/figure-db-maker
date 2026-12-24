/**
 * 주소창에 IP나 localhost를 넣고 들어온 요청인지 본다. 다른 이름은 FIGURE_DB_ALLOWED_HOSTS에 적은 것만 받는다.
 * 다른 사이트가 자기 이름을 127.0.0.1로 돌려놓으면(DNS 리바인딩) 브라우저는 그 사이트와 이 서버를 같은 곳으로 여겨
 * 읽기까지 허락한다. 이름을 돌려놓는 수법이라 IP로 들어온 요청은 여기에 걸리지 않는다.
 */
export function isKnownHost(host: string | null, more = process.env.FIGURE_DB_ALLOWED_HOSTS ?? ''): boolean {
  if (!host || !URL.canParse(`http://${host}`)) return false;
  // 숫자와 점으로만 된 이름은 URL이 IPv4로 확인한 것이고, IPv6는 []로 감싸여 있다
  const { hostname } = new URL(`http://${host}`);
  return hostname === 'localhost' || /^([\d.]+|\[.+\])$/.test(hostname) || more.split(',').some((m) => m.trim().toLowerCase() === hostname);
}

/** 브라우저가 붙여 주는 머리말로, 다른 사이트에서 온 요청인지 가린다 */
export function isForeign(headers: Headers): boolean {
  const site = headers.get('sec-fetch-site');
  const origin = headers.get('origin');
  return !!((site && site !== 'same-origin' && site !== 'none') || (origin && URL.canParse(origin) ? new URL(origin).host !== headers.get('host') : !!origin));
}
export const FOREIGN = '다른 사이트에서 온 요청은 받지 않습니다.';
export const UNKNOWN_HOST = '모르는 주소로 들어온 요청은 받지 않습니다. 주소창에 127.0.0.1을 넣어 열어 주세요.';

/** 받지 않을 요청이면 그 이유. 읽기는 주소만 본다 */
export function refusal(method: string, headers: Headers): string | null {
  if (!isKnownHost(headers.get('host'))) return UNKNOWN_HOST;
  return method !== 'GET' && method !== 'HEAD' && isForeign(headers) ? FOREIGN : null;
}
