import { circle, curve, ellipse, g, limb, line, n, path, poly, rect, stand, svg, tone, type Pt } from './kit';

export type Hair = 'long' | 'bob' | 'twin' | 'pony' | 'spiky' | 'braid';
export type Outfit = 'dress' | 'coat' | 'armor' | 'sundress' | 'tech' | 'hanbok';
export type Prop = 'staff' | 'spear' | 'violin' | 'umbrella' | 'drone' | 'none';
export type HeadGear = 'witch' | 'straw' | 'headphone' | 'ribbon' | 'crown' | 'pin' | 'none';

export interface HumanSpec {
  kind: 'human';
  title: string;
  hair: Hair;
  hairColor: string;
  eye: string;
  skin?: string;
  outfit: Outfit;
  main: string;
  sub: string;
  accent: string;
  prop: Prop;
  gear: HeadGear;
  base: string;
  /** 거울 반전 */
  flip?: boolean;
}

const CX = 130;

function eyes(x: number, y: number, s: number, color: string): string {
  const one = (ex: number, dir: number) =>
    ellipse(ex, y, 4.2 * s, 6.2 * s, tone(color, -0.45)) +
    ellipse(ex, y + 1.8 * s, 3.1 * s, 3.8 * s, color) +
    circle(ex + 1.3 * s, y - 2.3 * s, 1.5 * s, '#ffffff') +
    curve(
      `M${n(ex - 5 * s)} ${n(y - 4.6 * s)}Q${n(ex)} ${n(y - 8.6 * s)} ${n(ex + 5 * s)} ${n(y - 4.6 * s)}`,
      '#3a2c33',
      1.7 * s,
    ) +
    line([[ex + dir * 5 * s, y - 4.6 * s], [ex + dir * 6.6 * s, y - 3.4 * s]], '#3a2c33', 1.4 * s);
  return one(x - 10.5 * s, -1) + one(x + 10.5 * s, 1);
}

/** 얼굴 + 표정. s=1일 때 반지름 약 25 */
export function face(x: number, y: number, s: number, skin: string, eye: string): string {
  return (
    path(
      `M${n(x - 25 * s)} ${n(y - 6 * s)}C${n(x - 25 * s)} ${n(y + 12 * s)} ${n(x - 11 * s)} ${n(y + 27 * s)} ${n(x)} ${n(y + 28 * s)}` +
        `C${n(x + 11 * s)} ${n(y + 27 * s)} ${n(x + 25 * s)} ${n(y + 12 * s)} ${n(x + 25 * s)} ${n(y - 6 * s)}` +
        `C${n(x + 25 * s)} ${n(y - 34 * s)} ${n(x - 25 * s)} ${n(y - 34 * s)} ${n(x - 25 * s)} ${n(y - 6 * s)}Z`,
      skin,
    ) +
    ellipse(x - 14.5 * s, y + 13 * s, 4.2 * s, 2.3 * s, '#f0918c', 'opacity=".5"') +
    ellipse(x + 14.5 * s, y + 13 * s, 4.2 * s, 2.3 * s, '#f0918c', 'opacity=".5"') +
    eyes(x, y + 5 * s, s, eye) +
    curve(`M${n(x - 3 * s)} ${n(y + 17.5 * s)}Q${n(x)} ${n(y + 20 * s)} ${n(x + 3 * s)} ${n(y + 17.5 * s)}`, '#a8544f', 1.4 * s)
  );
}

/** 앞머리: 정수리를 덮고 뾰족한 가닥이 이마로 내려온다 */
export function bangs(x: number, y: number, s: number, color: string, spiky = false): string {
  const hi = tone(color, 0.28);
  const P = (a: number, b: number) => `${n(x + a * s)} ${n(y + b * s)}`;
  const front =
    `M${P(-29, 9)}C${P(-34, -18)} ${P(-22, -39)} ${P(1, -39)}C${P(24, -39)} ${P(34, -18)} ${P(29, 9)}` +
    `C${P(28, 0)} ${P(25, -7)} ${P(20, -12)}C${P(20, -6)} ${P(18, -1)} ${P(14, 3)}C${P(14, -5)} ${P(11, -11)} ${P(7, -15)}` +
    `C${P(5, -8)} ${P(1, -2)} ${P(-5, 2)}C${P(-3, -5)} ${P(-4, -11)} ${P(-6, -15)}C${P(-10, -8)} ${P(-15, -2)} ${P(-20, 1)}` +
    `C${P(-19, -5)} ${P(-20, -9)} ${P(-21, -11)}C${P(-26, -5)} ${P(-28, 2)} ${P(-29, 9)}Z`;
  const spikes = spiky
    ? path(
        `M${P(-30, -8)}L${P(-42, -20)}L${P(-28, -24)}L${P(-34, -42)}L${P(-14, -36)}L${P(-8, -54)}L${P(5, -39)}L${P(22, -50)}L${P(22, -33)}L${P(41, -34)}L${P(30, -18)}L${P(40, -6)}L${P(26, -6)}Z`,
        tone(color, -0.08),
      )
    : '';
  return (
    spikes +
    path(front, color) +
    curve(`M${P(-19, -22)}C${P(-12, -31)} ${P(2, -33)} ${P(13, -29)}`, hi, 3.4 * s, 'opacity=".75"')
  );
}

function hairBack(style: Hair, x: number, y: number, c: string): string {
  const d = tone(c, -0.2);
  const dd = tone(c, -0.32);
  const cap = ellipse(x, y - 4, 31, 34, d);
  switch (style) {
    case 'long':
      return (
        cap +
        path(
          `M${x - 30} ${y - 4}C${x - 44} ${y + 50} ${x - 36} ${y + 100} ${x - 54} ${y + 150}C${x - 38} ${y + 150} ${x - 30} ${y + 144} ${x - 24} ${y + 134}` +
            `C${x - 18} ${y + 152} ${x - 6} ${y + 160} ${x + 4} ${y + 162}C${x + 6} ${y + 152} ${x + 8} ${y + 146} ${x + 12} ${y + 138}` +
            `C${x + 20} ${y + 150} ${x + 34} ${y + 154} ${x + 48} ${y + 148}C${x + 34} ${y + 104} ${x + 44} ${y + 48} ${x + 30} ${y - 4}Z`,
          d,
        ) +
        curve(`M${x - 30} ${y + 40}C${x - 32} ${y + 80} ${x - 30} ${y + 110} ${x - 38} ${y + 138}`, dd, 3) +
        curve(`M${x + 31} ${y + 40}C${x + 32} ${y + 80} ${x + 28} ${y + 110} ${x + 36} ${y + 138}`, dd, 3)
      );
    case 'bob':
      return cap + path(`M${x - 31} ${y - 8}C${x - 40} ${y + 18} ${x - 36} ${y + 32} ${x - 30} ${y + 40}L${x + 30} ${y + 40}C${x + 36} ${y + 32} ${x + 40} ${y + 18} ${x + 31} ${y - 8}Z`, d);
    case 'twin': {
      const tail = (m: number) =>
        path(
          `M${x + m * 27} ${y - 14}C${x + m * 58} ${y - 22} ${x + m * 74} ${y + 20} ${x + m * 64} ${y + 66}C${x + m * 58} ${y + 96} ${x + m * 66} ${y + 116} ${x + m * 78} ${y + 128}` +
            `C${x + m * 52} ${y + 128} ${x + m * 40} ${y + 104} ${x + m * 42} ${y + 70}C${x + m * 44} ${y + 38} ${x + m * 44} ${y + 14} ${x + m * 27} ${y + 4}Z`,
          m < 0 ? d : tone(c, -0.1),
        ) + curve(`M${x + m * 46} ${y}C${x + m * 58} ${y + 24} ${x + m * 52} ${y + 60} ${x + m * 54} ${y + 96}`, dd, 2.6);
      return cap + tail(-1) + tail(1);
    }
    case 'pony':
      return (
        cap +
        path(
          `M${x + 10} ${y - 34}C${x + 56} ${y - 58} ${x + 82} ${y - 6} ${x + 70} ${y + 46}C${x + 62} ${y + 84} ${x + 74} ${y + 112} ${x + 88} ${y + 124}` +
            `C${x + 58} ${y + 126} ${x + 42} ${y + 96} ${x + 48} ${y + 56}C${x + 54} ${y + 16} ${x + 46} ${y - 10} ${x + 18} ${y - 20}Z`,
          d,
        ) +
        curve(`M${x + 46} ${y - 32}C${x + 66} ${y - 4} ${x + 58} ${y + 40} ${x + 58} ${y + 84}`, dd, 3)
      );
    case 'braid':
      return (
        cap +
        [0, 1, 2, 3, 4, 5].map((i) => ellipse(x + 33 + (i % 2) * 3 - i * 1.4, y + 24 + i * 17, 10.5 - i * 0.9, 11, i % 2 ? d : tone(c, -0.08))).join('') +
        path(`M${x + 22} ${y + 118}L${x + 34} ${y + 118}L${x + 30} ${y + 140}Z`, d)
      );
    case 'spiky':
      return path(
        `M${x - 28} ${y - 20}L${x - 42} ${y + 4}L${x - 30} ${y + 6}L${x - 38} ${y + 26}L${x - 22} ${y + 26}L${x + 22} ${y + 26}L${x + 38} ${y + 24}L${x + 31} ${y + 6}L${x + 43} ${y}L${x + 28} ${y - 20}Z`,
        d,
      );
  }
}

function headGear(kind: HeadGear, x: number, y: number, s: HumanSpec): string {
  const { main, accent, sub } = s;
  switch (kind) {
    case 'witch':
      return (
        path(`M${x - 26} ${y - 26}C${x - 18} ${y - 60} ${x - 4} ${y - 74} ${x + 26} ${y - 78}C${x + 18} ${y - 66} ${x + 24} ${y - 44} ${x + 27} ${y - 26}Z`, main) +
        path(`M${x + 6} ${y - 72}C${x + 14} ${y - 76} ${x + 20} ${y - 78} ${x + 26} ${y - 78}C${x + 18} ${y - 66} ${x + 24} ${y - 44} ${x + 27} ${y - 26}L${x + 14} ${y - 26}C${x + 16} ${y - 44} ${x + 12} ${y - 60} ${x + 6} ${y - 72}Z`, tone(main, -0.2)) +
        path(`M${x - 27} ${y - 32}Q${x} ${y - 24} ${x + 27} ${y - 32}L${x + 27} ${y - 22}Q${x} ${y - 14} ${x - 27} ${y - 22}Z`, accent) +
        ellipse(x, y - 19, 52, 10, main) +
        ellipse(x, y - 21, 40, 5.5, tone(main, 0.12)) +
        circle(x + 26, y - 78, 4, accent)
      );
    case 'straw':
      return (
        path(`M${x - 25} ${y - 22}C${x - 26} ${y - 56} ${x + 26} ${y - 56} ${x + 25} ${y - 22}Z`, '#ecca7e') +
        path(`M${x - 26} ${y - 32}Q${x} ${y - 24} ${x + 26} ${y - 32}L${x + 25} ${y - 21}Q${x} ${y - 13} ${x - 25} ${y - 21}Z`, accent) +
        ellipse(x, y - 18, 56, 9.5, '#dcb365') +
        ellipse(x, y - 20, 46, 6, '#f0d491') +
        path(`M${x + 24} ${y - 24}C${x + 38} ${y - 22} ${x + 46} ${y - 8} ${x + 50} ${y + 8}L${x + 42} ${y + 6}C${x + 38} ${y - 6} ${x + 32} ${y - 14} ${x + 22} ${y - 18}Z`, accent)
      );
    case 'headphone':
      return (
        curve(`M${x - 31} ${y}C${x - 34} ${y - 50} ${x + 34} ${y - 50} ${x + 31} ${y}`, sub, 6) +
        rect(x - 38, y - 9, 13, 24, 6, accent) +
        rect(x + 25, y - 9, 13, 24, 6, accent) +
        rect(x - 35, y - 4, 4, 14, 2, tone(accent, 0.45)) +
        rect(x + 31, y - 4, 4, 14, 2, tone(accent, 0.45))
      );
    case 'ribbon': {
      const bow = (bx: number) =>
        path(`M${bx} ${y - 14}L${bx - 13} ${y - 24}L${bx - 13} ${y - 4}Z`, accent) +
        path(`M${bx} ${y - 14}L${bx + 13} ${y - 24}L${bx + 13} ${y - 4}Z`, tone(accent, -0.12)) +
        circle(bx, y - 14, 3.6, tone(accent, -0.3));
      return bow(x - 31) + bow(x + 31);
    }
    case 'crown':
      return (
        poly([[x - 18, y - 33], [x - 21, y - 50], [x - 10, y - 42], [x, y - 56], [x + 10, y - 42], [x + 21, y - 50], [x + 18, y - 33]], accent) +
        rect(x - 18, y - 37, 36, 6, 2, tone(accent, -0.15)) +
        circle(x, y - 45, 2.6, sub)
      );
    case 'pin':
      return (
        line([[x + 6, y - 52], [x + 46, y - 26]], accent, 3) +
        circle(x + 47, y - 25, 5.5, accent) +
        circle(x + 47, y - 25, 2.6, tone(accent, 0.5)) +
        line([[x + 47, y - 19], [x + 47, y - 5]], accent, 1.6) +
        circle(x + 47, y - 3, 2.8, sub)
      );
    default:
      return '';
  }
}

export function human(s: HumanSpec): string {
  const skin = s.skin ?? '#fbdcc8';
  const skinD = tone(skin, -0.13);
  const hx = CX;
  const hy = 92;
  const ground = 428;
  const { main, sub, accent } = s;
  const mainD = tone(main, -0.18);
  const mainDD = tone(main, -0.32);
  const subD = tone(sub, -0.18);

  // ── 자세
  const shL: Pt = [CX - 21, 141];
  const shR: Pt = [CX + 21, 141];
  const poses: Record<Prop, { l: [Pt, Pt]; r: [Pt, Pt] }> = {
    staff: { l: [[CX - 34, 176], [CX - 50, 200]], r: [[CX + 42, 166], [CX + 60, 148]] },
    spear: { l: [[CX - 40, 172], [CX - 26, 200]], r: [[CX + 42, 170], [CX + 62, 158]] },
    violin: { l: [[CX - 44, 168], [CX - 34, 136]], r: [[CX + 44, 172], [CX + 22, 160]] },
    umbrella: { l: [[CX - 32, 178], [CX - 38, 210]], r: [[CX + 40, 164], [CX + 38, 136]] },
    drone: { l: [[CX - 36, 176], [CX - 24, 204]], r: [[CX + 46, 158], [CX + 66, 134]] },
    none: { l: [[CX - 40, 170], [CX - 44, 204]], r: [[CX + 38, 176], [CX + 28, 206]] },
  };
  const pose = poses[s.prop];

  const legL: [Pt, Pt, Pt] = [[CX - 11, 226], [CX - 14, 318], [CX - 16, 412]];
  const legR: [Pt, Pt, Pt] = [[CX + 11, 226], [CX + 19, 316], [CX + 15, 410]];
  const foot = (p: Pt, dir: number, c: string) =>
    path(`M${n(p[0] - 9)} ${n(p[1] - 10)}L${n(p[0] + 9)} ${n(p[1] - 10)}C${n(p[0] + 10 + dir * 5)} ${n(p[1] + 4)} ${n(p[0] + 11 + dir * 9)} ${n(p[1] + 15)} ${n(p[0] + 8 + dir * 5)} ${n(p[1] + 15)}L${n(p[0] - 8 + dir * 5)} ${n(p[1] + 15)}C${n(p[0] - 11 + dir * 9)} ${n(p[1] + 15)} ${n(p[0] - 10 + dir * 5)} ${n(p[1] + 4)} ${n(p[0] - 9)} ${n(p[1] - 10)}Z`, c);

  const leg = (l: [Pt, Pt, Pt], dir: number) => {
    const upper = s.outfit === 'coat' || s.outfit === 'tech' ? sub : s.outfit === 'armor' ? sub : skin;
    const boot = s.outfit === 'sundress' ? accent : s.outfit === 'armor' ? main : s.outfit === 'dress' ? tone(sub, -0.1) : mainDD;
    const shade = dir > 0 ? -0.1 : 0;
    const bare = s.outfit === 'sundress';
    const mid: Pt = [(l[1][0] + l[2][0]) / 2, (l[1][1] + l[2][1]) / 2 - 24];
    return (
      limb(l[0], l[1], 13, 9, shade ? tone(upper, shade) : upper) +
      limb(l[1], l[2], 9, 6.4, shade ? tone(upper, shade) : upper) +
      (bare ? '' : limb(mid, l[2], 10.4, 8, shade ? tone(boot, shade) : boot) + rect(mid[0] - 11, mid[1] - 8, 22, 6, 3, accent)) +
      foot(l[2], dir, shade ? tone(boot, shade) : boot)
    );
  };

  const arm = (sh: Pt, [e, h]: [Pt, Pt], side: number) => {
    const bare = s.outfit === 'sundress';
    const sleeve = side > 0 ? tone(main, -0.1) : main;
    const sk = side > 0 ? tone(skin, -0.05) : skin;
    if (bare) return limb(sh, e, 7.4, 6, sk) + limb(e, h, 6, 4.8, sk) + circle(h[0], h[1], 6, sk);
    if (s.outfit === 'hanbok') {
      const w: Pt = [h[0] - (h[0] - e[0]) * 0.15, h[1] - (h[1] - e[1]) * 0.15];
      return circle(h[0], h[1], 6, sk) + limb(sh, e, 9.5, 13, sleeve) + limb(e, w, 13, 9, sleeve) + limb(w, [w[0] + (h[0] - e[0]) * 0.02, w[1] + (h[1] - e[1]) * 0.02], 9.4, 9.4, sub);
    }
    if (s.outfit === 'dress')
      return limb(sh, e, 7, 6, sk) + limb(e, h, 6.6, 5.6, sub) + circle(h[0], h[1], 6.2, sub) + circle(sh[0], sh[1], 12.5, sleeve) + ellipse(sh[0] + side * 3, sh[1] + 9, 9, 3.6, accent);
    if (s.outfit === 'armor')
      return (
        limb(sh, e, 7.6, 6.6, sub) + limb(e, h, 8.6, 7, sleeve) + circle(e[0], e[1], 7.4, accent) + circle(h[0], h[1], 6.6, tone(sub, -0.1)) +
        path(`M${n(sh[0] - side * 9)} ${n(sh[1] - 12)}C${n(sh[0] + side * 10)} ${n(sh[1] - 20)} ${n(sh[0] + side * 24)} ${n(sh[1] - 4)} ${n(sh[0] + side * 20)} ${n(sh[1] + 15)}L${n(sh[0] - side * 5)} ${n(sh[1] + 10)}Z`, sleeve) +
        curve(`M${n(sh[0] + side * 20)} ${n(sh[1] + 14)}L${n(sh[0] - side * 4)} ${n(sh[1] + 9)}`, accent, 3)
      );
    // coat / tech
    return limb(sh, e, 10, 9, sleeve) + limb(e, h, 9, 8.4, sleeve) + circle(h[0], h[1], 6, sk) +
      (s.outfit === 'tech' ? limb([e[0] - 1, e[1]], [e[0] + 1, e[1]], 9.4, 9.4, accent) : '');
  };

  // ── 몸통/의상
  const torso = (c: string) =>
    path(`M${CX - 24} 134C${CX - 18} 129 ${CX + 18} 129 ${CX + 24} 134C${CX + 25} 156 ${CX + 17} 176 ${CX + 17} 190C${CX + 19} 204 ${CX + 23} 214 ${CX + 24} 230L${CX - 24} 230C${CX - 23} 214 ${CX - 19} 204 ${CX - 17} 190C${CX - 17} 176 ${CX - 25} 156 ${CX - 24} 134Z`, c);
  const neck = rect(CX - 7.5, 112, 15, 24, 6, skinD);

  let backCloth = '';
  let cloth = '';
  switch (s.outfit) {
    case 'dress':
      backCloth = path(`M${CX - 20} 190C${CX - 60} 240 ${CX - 72} 300 ${CX - 66} 330C${CX - 30} 350 ${CX + 30} 350 ${CX + 66} 330C${CX + 72} 300 ${CX + 60} 240 ${CX + 20} 190Z`, mainDD);
      cloth =
        torso(main) +
        path(`M${CX - 17} 188C${CX - 44} 224 ${CX - 60} 262 ${CX - 64} 300Q${CX - 48} 316 ${CX - 32} 303Q${CX - 16} 318 ${CX} 304Q${CX + 16} 318 ${CX + 32} 303Q${CX + 48} 316 ${CX + 64} 300C${CX + 60} 262 ${CX + 44} 224 ${CX + 17} 188Z`, main) +
        path(`M${CX - 64} 300Q${CX - 48} 316 ${CX - 32} 303Q${CX - 16} 318 ${CX} 304Q${CX + 16} 318 ${CX + 32} 303Q${CX + 48} 316 ${CX + 64} 300L${CX + 65} 312Q${CX + 48} 328 ${CX + 32} 315Q${CX + 16} 330 ${CX} 316Q${CX - 16} 330 ${CX - 32} 315Q${CX - 48} 328 ${CX - 65} 312Z`, sub) +
        path(`M${CX + 4} 190C${CX + 22} 226 ${CX + 32} 266 ${CX + 32} 303Q${CX + 48} 316 ${CX + 64} 300C${CX + 60} 262 ${CX + 44} 224 ${CX + 17} 188Z`, mainD) +
        curve(`M${CX - 14} 200C${CX - 26} 236 ${CX - 32} 268 ${CX - 32} 302`, mainD, 2.4) +
        path(`M${CX - 11} 130L${CX} 158L${CX + 11} 130C${CX + 6} 134 ${CX - 6} 134 ${CX - 11} 130Z`, sub) +
        rect(CX - 18.5, 183, 37, 9, 3, accent) +
        circle(CX, 187.5, 5.4, tone(accent, 0.35));
      break;
    case 'sundress':
      cloth =
        path(`M${CX - 20} 138C${CX - 10} 146 ${CX + 10} 146 ${CX + 20} 138C${CX + 21} 158 ${CX + 16} 174 ${CX + 17} 188L${CX - 17} 188C${CX - 16} 174 ${CX - 21} 158 ${CX - 20} 138Z`, main) +
        line([[CX - 17, 142], [CX - 13, 128]], main, 4) + line([[CX + 17, 142], [CX + 13, 128]], main, 4) +
        path(`M${CX - 17} 186C${CX - 36} 222 ${CX - 50} 262 ${CX - 58} 306C${CX - 30} 320 ${CX + 34} 320 ${CX + 66} 296C${CX + 52} 258 ${CX + 36} 222 ${CX + 17} 186Z`, main) +
        path(`M${CX + 2} 188C${CX + 16} 226 ${CX + 24} 268 ${CX + 22} 314C${CX + 40} 311 ${CX + 54} 304 ${CX + 66} 296C${CX + 52} 258 ${CX + 36} 222 ${CX + 17} 186Z`, mainD) +
        curve(`M${CX - 57} 299C${CX - 30} 312 ${CX + 34} 312 ${CX + 63} 289`, sub, 3.4) +
        curve(`M${CX - 55} 290C${CX - 30} 302 ${CX + 34} 302 ${CX + 60} 281`, sub, 1.8) +
        rect(CX - 18, 182, 36, 7, 3, sub);
      break;
    case 'coat':
      backCloth = path(`M${CX - 24} 136C${CX - 44} 200 ${CX - 60} 280 ${CX - 66} 346L${CX - 30} 356L${CX - 6} 300L${CX + 10} 300L${CX + 30} 358L${CX + 70} 340C${CX + 62} 280 ${CX + 44} 200 ${CX + 24} 136Z`, mainDD);
      cloth =
        torso(sub) +
        rect(CX - 20, 200, 40, 7, 2, tone(sub, -0.4)) +
        rect(CX - 5, 199, 10, 9, 2, accent) +
        path(`M${CX - 25} 132L${CX - 8} 130C${CX - 12} 170 ${CX - 16} 204 ${CX - 18} 232C${CX - 26} 276 ${CX - 34} 314 ${CX - 44} 344L${CX - 66} 334C${CX - 60} 270 ${CX - 40} 200 ${CX - 25} 132Z`, main) +
        path(`M${CX + 25} 132L${CX + 8} 130C${CX + 12} 170 ${CX + 16} 204 ${CX + 18} 232C${CX + 28} 276 ${CX + 36} 314 ${CX + 48} 340L${CX + 68} 328C${CX + 60} 270 ${CX + 40} 200 ${CX + 25} 132Z`, mainD) +
        curve(`M${CX - 8} 130C${CX - 12} 170 ${CX - 16} 204 ${CX - 18} 232C${CX - 26} 276 ${CX - 34} 314 ${CX - 44} 344`, accent, 2.6) +
        curve(`M${CX + 8} 130C${CX + 12} 170 ${CX + 16} 204 ${CX + 18} 232C${CX + 28} 276 ${CX + 36} 314 ${CX + 48} 340`, accent, 2.6) +
        path(`M${CX - 20} 130L${CX - 26} 114L${CX - 6} 124L${CX} 134L${CX + 6} 124L${CX + 26} 114L${CX + 20} 130L${CX} 146Z`, tone(main, 0.12));
      break;
    case 'tech':
      cloth =
        torso(main) +
        path(`M${CX - 30} 206C${CX - 14} 212 ${CX + 14} 212 ${CX + 30} 206L${CX + 34} 252C${CX + 14} 260 ${CX - 14} 260 ${CX - 34} 252Z`, main) +
        path(`M${CX + 6} 210C${CX + 14} 210 ${CX + 22} 208 ${CX + 30} 206L${CX + 34} 252C${CX + 26} 255 ${CX + 18} 257 ${CX + 8} 258Z`, mainD) +
        line([[CX, 134], [CX, 208]], accent, 2.6) +
        path(`M${CX - 24} 134L${CX - 16} 112L${CX + 16} 112L${CX + 24} 134Q${CX} 146 ${CX - 24} 134Z`, tone(main, 0.1)) +
        line([[CX - 24, 150], [CX - 14, 196]], sub, 5) + line([[CX + 24, 150], [CX + 14, 196]], sub, 5) +
        rect(CX - 33, 214, 14, 20, 3, sub) + rect(CX - 30, 219, 8, 3, 1.5, accent) +
        rect(CX - 25, 200, 50, 7, 3, subD);
      break;
    case 'armor':
      backCloth = path(`M${CX - 20} 138C${CX - 56} 220 ${CX - 70} 310 ${CX - 58} 384C${CX - 34} 372 ${CX - 20} 390 ${CX} 380C${CX + 20} 392 ${CX + 40} 372 ${CX + 60} 386C${CX + 70} 310 ${CX + 52} 220 ${CX + 20} 138Z`, accent) +
        path(`M${CX - 8} 200C${CX - 20} 270 ${CX - 22} 330 ${CX - 20} 383C${CX - 12} 386 ${CX - 6} 383 ${CX} 380C${CX + 4} 382 ${CX + 8} 384 ${CX + 14} 384C${CX + 20} 330 ${CX + 14} 270 ${CX + 8} 200Z`, tone(accent, -0.25));
      cloth =
        torso(sub) +
        path(`M${CX - 25} 133C${CX - 12} 127 ${CX + 12} 127 ${CX + 25} 133C${CX + 27} 158 ${CX + 15} 176 ${CX} 184C${CX - 15} 176 ${CX - 27} 158 ${CX - 25} 133Z`, main) +
        path(`M${CX} 129C${CX + 10} 129 ${CX + 18} 130 ${CX + 25} 133C${CX + 27} 158 ${CX + 15} 176 ${CX} 184Z`, mainD) +
        poly([[CX, 142], [CX + 7, 152], [CX, 164], [CX - 7, 152]], accent) +
        path(`M${CX - 22} 204L${CX - 4} 208L${CX - 10} 252L${CX - 36} 240Z`, main) +
        path(`M${CX + 22} 204L${CX + 4} 208L${CX + 10} 252L${CX + 36} 240Z`, mainD) +
        path(`M${CX - 7} 206L${CX + 7} 206L${CX + 9} 262L${CX} 270L${CX - 9} 262Z`, accent) +
        rect(CX - 22, 199, 44, 8, 3, tone(sub, -0.35));
      break;
    case 'hanbok':
      backCloth = '';
      cloth =
        path(`M${CX - 24} 160C${CX - 52} 214 ${CX - 78} 300 ${CX - 74} 404C${CX - 40} 420 ${CX + 40} 420 ${CX + 74} 404C${CX + 78} 300 ${CX + 52} 214 ${CX + 24} 160Z`, sub) +
        path(`M${CX + 4} 170C${CX + 24} 240 ${CX + 34} 330 ${CX + 32} 414C${CX + 50} 412 ${CX + 64} 409 ${CX + 74} 404C${CX + 78} 300 ${CX + 52} 214 ${CX + 24} 160Z`, subD) +
        [-44, -20, 6].map((o) => curve(`M${CX + o * 0.35} 186C${CX + o * 0.9} 260 ${CX + o * 1.2} 340 ${CX + o * 1.25} 412`, subD, 2)).join('') +
        curve(`M${CX - 74} 394C${CX - 40} 409 ${CX + 40} 409 ${CX + 74} 394`, accent, 4) +
        path(`M${CX - 25} 134C${CX - 14} 128 ${CX + 14} 128 ${CX + 25} 134L${CX + 27} 172Q${CX} 182 ${CX - 27} 172Z`, main) +
        path(`M${CX - 12} 129L${CX + 6} 152L${CX + 14} 129L${CX + 8} 128L${CX + 3} 141L${CX - 6} 128Z`, '#fffdf8') +
        path(`M${CX + 4} 152C${CX + 14} 146 ${CX + 22} 152 ${CX + 16} 158L${CX + 8} 156L${CX + 16} 214L${CX + 8} 214L${CX + 2} 156L${CX - 6} 206L${CX - 13} 204Z`, accent);
      break;
  }

  // ── 소품
  const hand = pose.r[1];
  let propBack = '';
  let propFront = '';
  if (s.prop === 'staff') {
    propBack = line([[hand[0] + 6, 60], [hand[0] - 6, 418]], '#8a6748', 6) + line([[hand[0] + 4.6, 62], [hand[0] - 7, 416]], '#a98360', 2);
    propFront =
      curve(`M${hand[0] + 6} 62C${hand[0] - 20} 50 ${hand[0] - 14} 14 ${hand[0] + 8} 14C${hand[0] + 30} 14 ${hand[0] + 32} 40 ${hand[0] + 18} 46`, '#8a6748', 6) +
      circle(hand[0] + 7, 34, 11, accent) + circle(hand[0] + 3.5, 30, 3.6, tone(accent, 0.6)) + circle(hand[0], hand[1], 6, skin);
  } else if (s.prop === 'spear') {
    propBack = line([[hand[0] + 7, 40], [hand[0] - 6, 420]], '#5d5148', 6);
    propFront =
      path(`M${hand[0] + 8} 2L${hand[0] + 19} 34L${hand[0] + 8} 54L${hand[0] - 4} 34Z`, '#dfe7ea') +
      path(`M${hand[0] + 8} 2L${hand[0] + 19} 34L${hand[0] + 8} 54Z`, '#aebcc4') +
      rect(hand[0] - 3, 50, 21, 7, 3, accent) + path(`M${hand[0] + 12} 56L${hand[0] + 42} 66L${hand[0] + 34} 78L${hand[0] + 44} 92L${hand[0] + 11} 82Z`, accent) + circle(hand[0], hand[1], 6.8, tone(sub, -0.1));
  } else if (s.prop === 'violin') {
    propFront = g(
      ellipse(0, 0, 15, 12, '#a4552c') + ellipse(-22, 0, 19, 15, '#a4552c') + ellipse(-22, 0, 14, 10.5, '#c4703d') + ellipse(-1, 0, 10, 8, '#c4703d') +
        rect(10, -2.6, 40, 5.2, 2, '#4a2d20') + line([[-26, 0], [48, 0]], '#f5e7c8', 1) + circle(52, 0, 4.4, '#4a2d20'),
      `transform="translate(${CX - 4} 134) rotate(172)"`,
    ) + line([[CX + 38, 176], [CX - 32, 92]], '#5a3b2a', 2.6) + circle(CX + 24, 160, 6.2, sub) + circle(pose.l[1][0], pose.l[1][1], 6.2, sub);
  } else if (s.prop === 'umbrella') {
    const ux = CX + 40;
    propBack =
      line([[ux, 20], [ux - 2, 150]], '#7a4a3a', 4) +
      path(`M${ux - 96} 62C${ux - 84} 8 ${ux - 30} -4 ${ux} 0C${ux + 34} 2 ${ux + 72} 18 ${ux + 80} 66Q${ux + 62} 54 ${ux + 42} 62Q${ux + 20} 50 ${ux} 60Q${ux - 24} 48 ${ux - 48} 60Q${ux - 72} 50 ${ux - 96} 62Z`, accent) +
      path(`M${ux} 0C${ux + 34} 2 ${ux + 72} 18 ${ux + 80} 66Q${ux + 62} 54 ${ux + 42} 62C${ux + 38} 36 ${ux + 22} 12 ${ux} 0Z`, tone(accent, -0.18)) +
      path(`M${ux} 0C${ux - 28} 10 ${ux - 46} 34 ${ux - 48} 60Q${ux - 24} 48 ${ux} 60Z`, tone(accent, 0.18));
    propFront = circle(hand[0], hand[1], 6, tone(skin, -0.05));
  } else if (s.prop === 'drone') {
    const dx = hand[0] + 6;
    propFront =
      ellipse(dx, 108, 22, 14, tone(sub, 0.1)) + ellipse(dx, 105, 22, 12, tone(sub, 0.3)) + circle(dx, 106, 7, '#1d2733') + circle(dx, 106, 3.8, accent) +
      line([[dx - 18, 98], [dx - 30, 86]], subD, 3) + line([[dx + 18, 98], [dx + 30, 86]], subD, 3) +
      ellipse(dx - 30, 85, 14, 2.6, accent, 'opacity=".8"') + ellipse(dx + 30, 85, 14, 2.6, accent, 'opacity=".8"');
  }

  const inner =
    stand(CX, ground, 72, s.base) +
    propBack +
    backCloth +
    hairBack(s.hair, hx, hy, s.hairColor) +
    (s.outfit === 'hanbok' ? '' : leg(legR, 1) + leg(legL, -1)) +
    arm(shR, pose.r, 1) +
    neck +
    (s.outfit === 'sundress' ? torso(skin) : '') +
    cloth +
    arm(shL, pose.l, -1) +
    face(hx, hy, 1, skin, s.eye) +
    bangs(hx, hy, 1, s.hairColor, s.hair === 'spiky') +
    (s.hair === 'long' || s.hair === 'bob' || s.hair === 'braid' || s.hair === 'twin' || s.hair === 'pony'
      ? path(`M${hx - 29} ${hy + 4}C${hx - 32} ${hy + 22} ${hx - 30} ${hy + 34} ${hx - 25} ${hy + 44}C${hx - 24} ${hy + 30} ${hx - 23} ${hy + 12} ${hx - 24} ${hy - 2}Z`, s.hairColor) +
        path(`M${hx + 29} ${hy + 4}C${hx + 32} ${hy + 22} ${hx + 30} ${hy + 34} ${hx + 25} ${hy + 44}C${hx + 24} ${hy + 30} ${hx + 23} ${hy + 12} ${hx + 24} ${hy - 2}Z`, tone(s.hairColor, -0.08))
      : '') +
    headGear(s.gear, hx, hy, s) +
    propFront;

  return svg(260, 450, s.flip ? g(inner, 'transform="translate(260 0) scale(-1 1)"') : inner, s.title);
}
