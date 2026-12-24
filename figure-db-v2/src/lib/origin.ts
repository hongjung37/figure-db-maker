/** 브라우저가 붙여 주는 머리말로, 다른 사이트에서 온 요청인지 가린다 */
export function isForeign(headers: Headers): boolean {
  const site = headers.get('sec-fetch-site');
  const origin = headers.get('origin');
  return !!((site && site !== 'same-origin' && site !== 'none') || (origin && URL.canParse(origin) ? new URL(origin).host !== headers.get('host') : !!origin));
}
export const FOREIGN = '다른 사이트에서 온 요청은 받지 않습니다.';
