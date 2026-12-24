/** SVG 조각을 문자열로 조립하는 작은 도구 모음. 외부 의존성 없음. */

export type Pt = [number, number];

export const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** hex 색을 검정/흰색 쪽으로 섞는다. amt>0 밝게, amt<0 어둡게 */
export function tone(hex: string, amt: number): string {
  const v = parseInt(hex.slice(1), 16);
  const target = amt >= 0 ? 255 : 0;
  // 흰색 계열은 그림자를 옅게 넣어야 회색으로 죽지 않는다
  const lum = ((v >> 16) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11) / 255;
  const k = Math.abs(amt) * (amt < 0 && lum > 0.82 ? 0.55 : 1);
  const ch = [v >> 16, (v >> 8) & 255, v & 255].map((c, i) => {
    // 그림자는 살짝 푸른 쪽으로 기울여 탁해지지 않게 한다
    const t = amt < 0 && i === 2 ? 40 : target;
    return Math.round(c + (t - c) * k);
  });
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}

export const path = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const line = (pts: Pt[], color: string, w: number, extra = '') =>
  `<path d="M${pts.map((p) => p.map(n).join(' ')).join('L')}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const curve = (d: string, color: string, w: number, extra = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const circle = (x: number, y: number, r: number, fill: string, extra = '') =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
export const ellipse = (x: number, y: number, rx: number, ry: number, fill: string, extra = '') =>
  `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
export const rect = (x: number, y: number, w: number, h: number, r: number, fill: string, extra = '') =>
  `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${fill}" ${extra}/>`;
export const poly = (pts: Pt[], fill: string, extra = '') =>
  `<polygon points="${pts.map((p) => p.map(n).join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
export const g = (inner: string, attrs = '') => `<g ${attrs}>${inner}</g>`;

/** 굵기가 변하는 팔다리: 시작/끝 반지름이 다른 캡슐 */
export function limb(a: Pt, b: Pt, ra: number, rb: number, fill: string): string {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const px = Math.cos(ang + Math.PI / 2);
  const py = Math.sin(ang + Math.PI / 2);
  return (
    path(
      `M${n(a[0] + px * ra)} ${n(a[1] + py * ra)}L${n(b[0] + px * rb)} ${n(b[1] + py * rb)}` +
        `L${n(b[0] - px * rb)} ${n(b[1] - py * rb)}L${n(a[0] - px * ra)} ${n(a[1] - py * ra)}Z`,
      fill,
    ) +
    circle(a[0], a[1], ra, fill) +
    circle(b[0], b[1], rb, fill)
  );
}

/** pad: 위로 튀어나온 귀·머리카락을 위한 여백 */
export function svg(w: number, h: number, body: string, title: string, pad = 0): string {
  const inner = pad ? g(body, `transform="translate(0 ${pad})"`) : body;
  h += pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="${n(w * 2)}" height="${n(h * 2)}" role="img" aria-label="${title}">${inner}</svg>`;
}

/** 받침대 원판 */
export function stand(cx: number, y: number, rx: number, color: string): string {
  const ry = rx * 0.17;
  return (
    ellipse(cx, y + 7, rx, ry, tone(color, -0.35)) +
    rect(cx - rx, y, rx * 2, 7, 0, tone(color, -0.35)) +
    ellipse(cx, y, rx, ry, color) +
    ellipse(cx, y, rx * 0.86, ry * 0.8, tone(color, 0.12))
  );
}
