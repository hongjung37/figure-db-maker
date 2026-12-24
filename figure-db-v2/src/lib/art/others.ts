import { circle, curve, ellipse, g, limb, line, n, path, poly, rect, stand, svg, tone } from './kit';
import { bangs, face, type Hair } from './human';

// ───────────────────────── 데포르메(SD)
export interface ChibiSpec {
  kind: 'chibi';
  title: string;
  hair: Hair;
  hairColor: string;
  eye: string;
  main: string;
  sub: string;
  accent: string;
  gear: 'bunny' | 'sailor' | 'ribbon' | 'cap' | 'none';
  prop: 'bag' | 'letter' | 'fish' | 'violin' | 'none';
  base: string;
}

export function chibi(s: ChibiSpec): string {
  const x = 100;
  const y = 88;
  const S = 1.75;
  const skin = '#fcdfcc';
  const d = tone(s.hairColor, -0.2);
  const back =
    s.hair === 'twin'
      ? [-1, 1].map((m) => path(`M${x + m * 44} ${y - 14}C${x + m * 86} ${y - 30} ${x + m * 104} ${y + 26} ${x + m * 80} ${y + 74}C${x + m * 74} ${y + 88} ${x + m * 62} ${y + 82} ${x + m * 62} ${y + 66}C${x + m * 66} ${y + 40} ${x + m * 62} ${y + 24} ${x + m * 42} ${y + 16}Z`, m < 0 ? d : tone(s.hairColor, -0.1))).join('')
      : s.hair === 'long' || s.hair === 'braid'
        ? path(`M${x - 54} ${y - 10}C${x - 72} ${y + 40} ${x - 66} ${y + 76} ${x - 58} ${y + 102}L${x + 58} ${y + 102}C${x + 66} ${y + 76} ${x + 72} ${y + 40} ${x + 54} ${y - 10}Z`, d)
        : path(`M${x - 53} ${y - 10}C${x - 66} ${y + 20} ${x - 62} ${y + 44} ${x - 50} ${y + 56}L${x + 50} ${y + 56}C${x + 62} ${y + 44} ${x + 66} ${y + 20} ${x + 53} ${y - 10}Z`, d);

  const mainD = tone(s.main, -0.18);
  const gy = 226;
  const legs =
    limb([x - 13, 186], [x - 14, 214], 9, 8, s.sub) + limb([x + 13, 186], [x + 14, 214], 9, 8, tone(s.sub, -0.08)) +
    ellipse(x - 16, 219, 13, 8, s.accent) + ellipse(x + 16, 219, 13, 8, tone(s.accent, -0.12));
  const body =
    path(`M${x - 22} 138C${x - 30} 158 ${x - 36} 178 ${x - 36} 194Q${x} 206 ${x + 36} 194C${x + 36} 178 ${x + 30} 158 ${x + 22} 138Z`, s.main) +
    path(`M${x + 6} 138C${x + 16} 160 ${x + 18} 182 ${x + 16} 200Q${x + 28} 198 ${x + 36} 194C${x + 36} 178 ${x + 30} 158 ${x + 22} 138Z`, mainD) +
    path(`M${x - 36} 187Q${x} 199 ${x + 36} 187L${x + 36} 195Q${x} 207 ${x - 36} 195Z`, s.sub) +
    circle(x, 164, 2.6, s.accent) + circle(x, 177, 2.6, s.accent);
  const armL = limb([x - 23, 150], [x - 42, 172], 8, 8.4, s.main) + circle(x - 46, 177, 7, skin);
  const armR = limb([x + 23, 150], [x + 44, 160], 8, 8.4, mainD) + circle(x + 50, 160, 7, skin);
  const collar =
    s.gear === 'sailor'
      ? path(`M${x - 26} 138L${x} 164L${x + 26} 138Q${x} 130 ${x - 26} 138Z`, s.accent) + curve(`M${x - 22} 140L${x} 160L${x + 22} 140`, '#fff', 2) + circle(x, 164, 5, s.sub)
      : path(`M${x - 24} 137Q${x} 152 ${x + 24} 137L${x + 20} 146Q${x} 160 ${x - 20} 146Z`, s.accent);

  let gearBack = '';
  let gear = '';
  if (s.gear === 'bunny') {
    const ear = (m: number, rot: number) =>
      g(ellipse(0, -30, 13, 36, '#fffaf4') + ellipse(0, -28, 6.5, 26, '#f3b8b6'), `transform="translate(${x + m * 24} ${y - 52}) rotate(${rot})"`);
    gearBack = ear(-1, -14) + ear(1, 20);
    gear = path(`M${x - 46} ${y - 42}Q${x} ${y - 82} ${x + 46} ${y - 42}L${x + 42} ${y - 34}Q${x} ${y - 72} ${x - 42} ${y - 34}Z`, s.accent);
  } else if (s.gear === 'sailor') {
    gear =
      ellipse(x + 4, y - 68, 38, 15, '#fbfdff') + rect(x - 28, y - 66, 64, 13, 5, s.accent) + ellipse(x + 4, y - 72, 34, 11, '#ffffff') +
      path(`M${x + 34} ${y - 58}L${x + 54} ${y - 48}L${x + 46} ${y - 38}L${x + 30} ${y - 54}Z`, s.accent);
  } else if (s.gear === 'ribbon') {
    gear = [-1, 1].map((m) => path(`M${x + m * 44} ${y - 30}l-15 -13v26z`, s.accent) + path(`M${x + m * 44} ${y - 30}l15 -13v26z`, tone(s.accent, -0.12)) + circle(x + m * 44, y - 30, 4.6, tone(s.accent, -0.3))).join('');
  } else if (s.gear === 'cap') {
    gear =
      path(`M${x - 45} ${y - 32}C${x - 46} ${y - 86} ${x + 46} ${y - 86} ${x + 45} ${y - 32}Q${x} ${y - 46} ${x - 45} ${y - 32}Z`, s.accent) +
      path(`M${x - 45} ${y - 32}Q${x} ${y - 48} ${x + 45} ${y - 32}Q${x + 38} ${y - 20} ${x} ${y - 26}Q${x - 38} ${y - 20} ${x - 45} ${y - 32}Z`, tone(s.accent, -0.3)) +
      rect(x - 9, y - 64, 18, 13, 2, '#fff6e6') + path(`M${x - 9} ${y - 64}L${x} ${y - 56}L${x + 9} ${y - 64}`, 'none', `stroke="${tone(s.accent, -0.2)}" stroke-width="1.6"`);
  }

  let prop = '';
  if (s.prop === 'bag')
    prop = curve(`M${x - 20} 140L${x + 28} 180`, '#8a5a36', 4) + rect(x + 14, 170, 34, 26, 5, '#b5794a') + path(`M${x + 14} 175Q${x + 31} 192 ${x + 48} 175L${x + 48} 172Q${x + 31} 166 ${x + 14} 172Z`, '#94602f') + circle(x + 31, 183, 2.6, '#f2d38c');
  else if (s.prop === 'letter')
    prop = g(rect(-17, -12, 34, 24, 2, '#fffaf0') + curve('M-17 -11L0 3L17 -11', '#d9c7a8', 1.8) + circle(0, 3, 4.2, '#d2504c'), `transform="translate(${x + 60} 148) rotate(-12)"`);
  else if (s.prop === 'fish')
    prop = g(path('M-20 0C-12 -13 12 -13 20 0C12 13 -12 13 -20 0Z', '#7fb8d6') + path('M17 0L31 -10L31 10Z', '#5f9cbc') + circle(-10, -2, 2.4, '#1d2f3d') + curve('M-2 -7Q3 0 -2 7', '#5f9cbc', 2), `transform="translate(${x + 60} 150) rotate(-20)"`);
  else if (s.prop === 'violin')
    prop = g(ellipse(0, 0, 12, 10, '#a4552c') + ellipse(-17, 0, 14, 12, '#a4552c') + ellipse(-17, 0, 9.5, 8, '#c4703d') + rect(8, -2, 28, 4, 2, '#4a2d20'), `transform="translate(${x + 54} 152) rotate(-58)"`);

  return svg(
    200, 244,
    stand(x, gy, 54, s.base) + gearBack + back + legs + armR + body + collar + armL +
      face(x, y, S, skin, s.eye) + bangs(x, y, S, s.hairColor, s.hair === 'spiky') + gear + prop,
    s.title,
    s.gear === 'bunny' ? 40 : s.hair === 'spiky' ? 8 : 0,
  );
}

// ───────────────────────── 메카
export interface MechaSpec {
  kind: 'mecha';
  title: string;
  main: string;
  sub: string;
  accent: string;
  glow: string;
  type: 'hero' | 'heavy' | 'hound';
  base: string;
}

export function mecha(s: MechaSpec): string {
  const x = 150;
  const { main, sub, accent, glow } = s;
  const md = tone(main, -0.17);
  const sd = tone(sub, -0.2);
  const joint = '#4d565e';
  if (s.type === 'hound') {
    const leg = (lx: number, f: number, c: string, cd: string) =>
      circle(lx, 128, 13, joint) + poly([[lx - 12, 118], [lx + 14, 122], [lx + 8 * f + 9, 168], [lx + 8 * f - 9, 166]], c) + circle(lx + 8 * f, 170, 8, joint) +
      poly([[lx + 8 * f - 8, 170], [lx + 8 * f + 8, 170], [lx - 4 * f + 7, 210], [lx - 4 * f - 7, 210]], cd) + poly([[lx - 4 * f - 12, 208], [lx - 4 * f + 15, 208], [lx - 4 * f + 20, 221], [lx - 4 * f - 13, 221]], accent);
    return svg(300, 244,
      stand(150, 226, 124, s.base) +
      leg(98, -1, md, sd) + leg(212, 1, md, sd) +
      path('M44 92L20 60L30 54L66 84Z', sd) + circle(22, 56, 6, glow) +
      path('M56 84L206 70L236 96L214 134L78 138L52 114Z', main) + path('M78 138L214 134L236 96L160 104L70 116Z', md) +
      poly([[92, 82], [150, 76], [142, 54], [108, 58]], sub) + poly([[150, 76], [186, 73], [170, 50], [142, 54]], sd) +
      rect(100, 40, 62, 11, 4, joint) + rect(156, 38, 34, 15, 4, accent) +
      leg(76, -1, main, sub) + leg(190, 1, main, sub) +
      path('M212 88L226 48L266 44L288 66L284 82L250 92L232 108Z', main) + path('M284 82L250 92L232 108L236 86L288 72Z', md) +
      poly([[230, 50], [226, 22], [246, 45]], accent) + poly([[246, 47], [250, 20], [264, 44]], tone(accent, -0.15)) +
      path('M248 60L272 58L268 68L250 70Z', '#1b242c') + rect(253, 61.5, 15, 4.6, 2, glow) + circle(132, 104, 10, '#1b242c') + circle(132, 104, 5.4, glow),
      s.title);
  }
  const heavy = s.type === 'heavy';
  const w = heavy ? 1.14 : 1;
  const X = (v: number) => x + v * w;
  const leg = (m: number) => {
    const c = m > 0 ? md : main;
    const c2 = m > 0 ? sd : sub;
    return (
      circle(X(m * 21), 214, 12, joint) +
      poly([[X(m * 9), 210], [X(m * 38), 210], [X(m * 42), 262], [X(m * 16), 262]], c2) +
      circle(X(m * 31), 268, 11, joint) + poly([[X(m * 18), 256], [X(m * 31), 246], [X(m * 46), 256], [X(m * 43), 278], [X(m * 20), 278]], accent) +
      poly([[X(m * 17), 276], [X(m * 48), 276], [X(m * 60), 332], [X(m * 15), 332]], c) + poly([[X(m * 26), 282], [X(m * 40), 282], [X(m * 44), 326], [X(m * 25), 326]], c2) +
      poly([[X(m * 12), 332], [X(m * 60), 332], [X(m * 72), 350], [X(m * 8), 350]], accent)
    );
  };
  const arm = (m: number) => {
    const c = m > 0 ? md : main;
    const c2 = m > 0 ? sd : sub;
    const P = heavy ? 10 : 0;
    return (
      circle(X(m * 60), 122, 11, joint) + poly([[X(m * 53), 130], [X(m * 76), 130], [X(m * 74), 164], [X(m * 58), 164]], c2) + circle(X(m * 67), 168, 9, joint) +
      poly([[X(m * 54), 170], [X(m * 82), 170], [X(m * 86), 214], [X(m * 58), 214]], c) + rect(X(m * 71) - 8, 176, 16, 5, 2, accent) + rect(X(m * 72) - 10, 214, 20, 15, 5, joint) +
      path(`M${n(X(m * 44))} 96L${n(X(m * (76 + P)))} ${90 - P}L${n(X(m * (92 + P)))} 116L${n(X(m * (84 + P)))} 138L${n(X(m * 50))} 134Z`, c) +
      path(`M${n(X(m * 50))} 134L${n(X(m * (84 + P)))} 138L${n(X(m * (92 + P)))} 116L${n(X(m * 60))} 120Z`, tone(c, -0.12))
    );
  };
  const backUnit = heavy
    ? [-1, 1].map((m) => rect(X(m * 46) - 13, 18, 26, 84, 5, m > 0 ? sd : sub) + rect(X(m * 46) - 8, 10, 16, 12, 3, joint) + rect(X(m * 46) - 13, 40, 26, 6, 0, accent)).join('')
    : [-1, 1].map((m) => path(`M${X(m * 26)} 118L${X(m * 116)} 42L${X(m * 132)} 78L${X(m * 58)} 150Z`, m > 0 ? sd : sub) + path(`M${X(m * 26)} 118L${X(m * 116)} 42L${X(m * 120)} 52L${X(m * 34)} 128Z`, accent)).join('');
  const body =
    poly([[X(-26), 176], [X(26), 176], [X(32), 206], [X(0), 222], [X(-32), 206]], sub) + poly([[X(0), 176], [X(26), 176], [X(32), 206], [X(0), 222]], sd) +
    poly([[X(-11), 192], [X(11), 192], [X(8), 226], [X(-8), 226]], accent) + rect(X(-20), 158, 40 * w, 22, 4, joint) +
    path(`M${X(-48)} 98L${X(48)} 98L${X(42)} 142L${X(22)} 164L${X(-22)} 164L${X(-42)} 142Z`, main) + path(`M${X(0)} 98L${X(48)} 98L${X(42)} 142L${X(22)} 164L${X(0)} 164Z`, md) +
    poly([[X(-40), 108], [X(-12), 112], [X(-14), 132], [X(-34), 128]], accent) + poly([[X(40), 108], [X(12), 112], [X(14), 132], [X(34), 128]], tone(accent, -0.15)) +
    circle(x, 134, 11, '#1b242c') + circle(x, 134, 7, glow) + circle(x - 2, 131, 2.4, '#fff', 'opacity=".85"');
  const head =
    rect(x - 9, 84, 18, 16, 3, joint) +
    path(`M${x - 22} 62C${x - 22} 34 ${x + 22} 34 ${x + 22} 62L${x + 18} 88L${x} 96L${x - 18} 88Z`, main) + path(`M${x} 41C${x + 14} 41 ${x + 22} 46 ${x + 22} 62L${x + 18} 88L${x} 96Z`, md) +
    path(`M${x - 17} 62L${x + 17} 62L${x + 13} 74L${x - 13} 74Z`, '#1b242c') + (heavy ? circle(x + 4, 68, 4, glow) : rect(x - 12, 65, 9, 4.4, 2, glow) + rect(x + 3, 65, 9, 4.4, 2, glow)) +
    poly([[x - 7, 80], [x + 7, 80], [x + 4, 92], [x - 4, 92]], sub) +
    (heavy ? rect(x - 6, 32, 12, 14, 3, accent) : path(`M${x - 5} 58L${x - 8} 30Q${x + 4} 14 ${x + 26} 12Q${x + 10} 28 ${x + 6} 58Z`, accent) + rect(x + 17, 56, 8, 18, 3, joint) + line([[x + 21, 58], [x + 30, 26]], joint, 3));
  const weapon = heavy
    ? rect(X(68), 196, 16, 118, 4, joint) + rect(X(64), 226, 24, 40, 4, sub) + rect(X(70), 304, 12, 26, 3, '#323a41')
    : g(rect(-5, -4, 10, 38, 3, joint) + rect(-13, -10, 26, 7, 3, accent) + poly([[-7, -10], [7, -10], [5, -146], [0, -160], [-5, -146]], tone(glow, 0.35)) + poly([[0, -10], [7, -10], [5, -146], [0, -160]], glow), `transform="translate(${X(72)} 222) rotate(24)"`);
  return svg(300, 374, stand(x, 352, 96, s.base) + backUnit + leg(1) + leg(-1) + (heavy ? '' : weapon) + arm(1) + body + arm(-1) + head + (heavy ? weapon : ''), s.title);
}

// ───────────────────────── 크리처 / 마스코트
export interface CreatureSpec {
  kind: 'creature';
  title: string;
  type: 'dragon' | 'whale' | 'rabbit';
  main: string;
  sub: string;
  accent: string;
  base: string;
}

export function creature(s: CreatureSpec): string {
  const { main, sub, accent } = s;
  const d = tone(main, -0.17);
  const eye = (x: number, y: number, r: number) => ellipse(x, y, r, r * 1.25, '#2a2630') + circle(x + r * 0.35, y - r * 0.45, r * 0.38, '#fff');
  if (s.type === 'whale')
    return svg(300, 214,
      ellipse(150, 194, 116, 16, tone(s.base, -0.3)) + ellipse(150, 189, 116, 16, s.base) +
      path('M44 176Q62 160 80 174Q98 158 118 174Q138 158 156 174Q176 158 194 174Q214 158 232 174Q246 164 256 176Q240 196 150 197Q60 196 44 176Z', '#a9dbe6') +
      path('M222 88C246 84 252 64 246 40C262 42 270 54 272 64C278 52 290 46 300 48C298 82 272 116 230 122Z', d) +
      path('M22 112C22 58 84 34 142 38C202 42 250 78 246 112C240 156 190 178 126 176C62 174 22 152 22 112Z', main) +
      path('M22 118C30 140 90 154 150 150C196 146 232 130 245 116C238 157 190 178 126 176C62 174 24 154 22 118Z', sub) +
      [0, 1, 2, 3].map((i) => curve(`M${70 + i * 26} ${154 + (i % 2)}Q${72 + i * 26} 165 ${78 + i * 26} 172`, tone(sub, -0.13), 2.2)).join('') +
      path('M150 142C168 146 180 160 178 176C160 176 146 166 140 152Z', d) + eye(66, 106, 6.4) + ellipse(52, 122, 8, 4.4, '#f29d98', 'opacity=".7"') + curve('M78 124Q86 132 96 126', '#2a2630', 2.6) +
      curve('M126 34C124 18 112 12 104 16', '#a9dbe6', 5) + curve('M128 34C130 16 144 10 152 16', '#a9dbe6', 5) + circle(103, 19, 5, '#a9dbe6') + circle(153, 19, 5, '#a9dbe6') +
      path('M178 50L190 20L210 32L200 58Z', accent) + rect(182, 12, 22, 14, 3, tone(accent, 0.75), 'transform="rotate(18 193 19)"') + path('M190 6L208 12L186 -2Z', tone(accent, -0.2)),
      s.title);
  if (s.type === 'rabbit')
    return svg(180, 236,
      stand(90, 216, 60, s.base) + g(ellipse(0, -36, 14, 42, main) + ellipse(0, -32, 7, 30, '#f3b4ae'), 'transform="translate(64 72) rotate(-12)"') +
      g(path('M-14 0C-16 -46 -8 -74 4 -74C22 -70 34 -54 40 -36C28 -44 20 -44 14 -36L14 0Z', main) + path('M-6 0C-8 -34 -4 -56 4 -60C12 -52 14 -46 8 -34L7 0Z', '#f3b4ae'), 'transform="translate(112 70) rotate(8)"') +
      ellipse(90, 170, 50, 46, main) + path('M100 126C132 130 144 160 138 184C130 206 108 216 92 216C116 196 118 160 100 126Z', d) + ellipse(88, 176, 30, 32, sub) +
      ellipse(90, 100, 52, 44, main) + eye(70, 100, 6) + eye(110, 100, 6) + ellipse(56, 114, 8, 4.6, '#f29d98', 'opacity=".7"') + ellipse(124, 114, 8, 4.6, '#f29d98', 'opacity=".7"') +
      path('M85 108L95 108L90 114Z', '#cf6f6c') + curve('M80 119Q85 124 90 118Q95 124 100 119', '#5e4a4a', 2.2) +
      path('M52 136Q90 158 128 136L130 146Q90 170 50 146Z', accent) + path('M108 148L124 150L120 184L104 180Z', tone(accent, -0.14)) +
      ellipse(50, 170, 13, 18, main) + ellipse(130, 170, 13, 18, d) + ellipse(62, 210, 22, 11, main) + ellipse(116, 210, 22, 11, d) +
      rect(60, 160, 42, 30, 3, '#fffaf0') + curve('M60 161L81 178L102 161', '#dcc9a9', 2.2) + circle(81, 177, 5.4, '#d2504c'),
      s.title, 10);
  // dragon
  return svg(300, 270,
    stand(150, 248, 104, s.base) +
    path('M190 206C240 214 270 190 262 152C258 134 244 130 238 140C250 162 230 184 190 176Z', d) + path('M238 142L226 118L258 122L254 146Z', accent) +
    path('M176 120C196 60 244 26 290 34C272 46 274 58 282 70C264 68 256 78 256 94C240 88 226 96 222 114C210 108 196 122 192 144Z', accent) + path('M176 120C200 76 246 40 290 34C250 58 214 92 192 144Z', tone(accent, -0.2)) +
    path('M124 120C100 64 58 34 14 42C32 52 30 64 24 76C42 74 50 82 50 98C66 90 78 98 84 116C96 110 106 122 112 142Z', tone(accent, 0.08)) + path('M124 120C98 78 54 46 14 42C54 62 90 96 112 142Z', tone(accent, -0.12)) +
    path('M102 160C100 128 128 116 150 116C178 116 202 132 202 170C204 214 184 240 150 240C116 240 100 214 102 160Z', main) + path('M168 118C190 124 202 142 202 170C204 214 184 240 158 240C186 210 188 160 168 118Z', d) +
    path('M118 168C120 146 178 146 180 168C184 210 170 234 149 234C128 234 114 210 118 168Z', sub) + [172, 188, 204, 220].map((yy) => curve(`M${122 + (yy - 172) * 0.14} ${yy}Q149 ${yy + 7} ${177 - (yy - 172) * 0.14} ${yy}`, tone(sub, -0.13), 2)).join('') +
    ellipse(112, 236, 24, 13, main) + ellipse(188, 236, 24, 13, d) + [100, 112, 124].map((a) => circle(a, 243, 3.4, '#fff8ea')).join('') + [176, 188, 200].map((a) => circle(a, 243, 3.4, '#fff8ea')).join('') +
    path('M124 44L104 8L140 34Z', '#fff1d6') + path('M176 44L196 8L160 34Z', '#ead7b4') +
    path('M92 82C90 44 124 28 150 28C178 28 210 44 208 82C208 118 184 136 150 136C116 136 92 118 92 82Z', main) + path('M176 34C198 42 209 58 208 82C208 118 184 136 158 136C188 120 196 70 176 34Z', d) +
    ellipse(150, 110, 36, 21, sub) + circle(139, 105, 2.4, tone(d, -0.3)) + circle(161, 105, 2.4, tone(d, -0.3)) + curve('M130 115Q150 128 170 115', tone(d, -0.35), 2.6) + poly([[136, 118], [142, 120.5], [138, 127]], '#fffaf0') +
    eye(120, 80, 7.4) + eye(180, 80, 7.4) + poly([[150, 30], [142, 46], [158, 46]], accent) + poly([[150, 44], [144, 58], [156, 58]], accent) +
    limb([112, 164], [128, 190], 9, 7, main) + limb([190, 164], [172, 190], 9, 7, d) + circle(150, 194, 15, tone(accent, 0.55)) + circle(145, 188, 4.6, '#fff', 'opacity=".9"'),
    s.title);
}

// ───────────────────────── 사진이 없는 항목용 실루엣
export function placeholder(kind: 'scale' | 'sd' | 'kit' | 'prize' | 'goods'): string {
  const c = '#8fa19b';
  const o = 'opacity=".42"';
  if (kind === 'sd')
    return svg(200, 244, g(stand(100, 226, 54, c) + circle(100, 88, 56, c) + path('M78 136h44l14 60q-36 12-72 0z', c) + rect(78, 190, 16, 32, 7, c) + rect(106, 190, 16, 32, 7, c), o), '사진 없음');
  if (kind === 'kit')
    return svg(300, 374, g(stand(150, 352, 96, c) + poly([[128, 44], [172, 44], [168, 90], [132, 90]], c) + poly([[70, 96], [230, 96], [212, 170], [88, 170]], c) + rect(66, 140, 28, 90, 6, c) + rect(206, 140, 28, 90, 6, c) + poly([[108, 176], [146, 176], [136, 350], [88, 350]], c) + poly([[154, 176], [192, 176], [212, 350], [164, 350]], c), o), '사진 없음');
  if (kind === 'goods')
    return svg(220, 260, g(rect(40, 20, 140, 190, 18, c) + rect(20, 222, 180, 16, 8, c), o), '사진 없음');
  return svg(260, 450, g(stand(130, 428, 72, c) + circle(130, 92, 34, c) + path('M106 134q24-8 48 0l4 60 44 118q-72 24-144 0l44-118z', c) + rect(108, 300, 17, 122, 8, c) + rect(135, 300, 17, 122, 8, c) + line([[108, 146], [90, 206]], c, 15) + line([[152, 146], [170, 206]], c, 15), o), '사진 없음');
}
