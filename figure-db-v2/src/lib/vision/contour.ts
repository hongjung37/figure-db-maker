/**
 * 모델 없이 도는 윤곽 기반 탐지기.
 * 딥러닝이 아니라 고전적인 영상 처리다. 배경이 단순한 진열장 사진에서 쓸 만한 초안을 만들어 주는 것이 목표다.
 */
export interface RawImage {
  /** RGB 3바이트씩 */
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}
export interface Detection {
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
}

export function edgeMap({ data, width: W, height: H }: RawImage): Float32Array {
  const out = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      let g = 0;
      for (let c = 0; c < 3; c++) {
        const dx = data[(i + 1) * 3 + c] - data[(i - 1) * 3 + c];
        const dy = data[(i + W) * 3 + c] - data[(i - W) * 3 + c];
        g = Math.max(g, Math.abs(dx) + Math.abs(dy));
      }
      out[i] = g;
    }
  return out;
}

/** 상위 share만큼의 뚜렷한 윤곽만 남긴다. 단색 사진의 잡음을 줍지 않도록 하한을 둔다. */
function threshold(e: Float32Array, share: number): number {
  const hist = new Uint32Array(256);
  for (const v of e) hist[Math.min(255, v | 0)]++;
  let acc = 0;
  for (let i = 255; i >= 0; i--) {
    acc += hist[i];
    if (acc > e.length * share) return Math.max(22, i);
  }
  return 22;
}

/** 선반 판이나 문틀처럼 화면을 길게 가로지르는 선. 피규어를 하나로 이어 붙이므로 지운다. */
export function structuralLines(mask: Uint8Array, W: number, H: number): { rows: number[]; cols: number[] } {
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? mask[y * W + x] : 0);
  const rows: number[] = [];
  const cols: number[] = [];
  for (let y = 0; y < H; y++) {
    let c = 0;
    for (let x = 0; x < W; x++) c += at(x, y) | at(x, y - 1) | at(x, y + 1);
    if (c > W * 0.62) rows.push(y);
  }
  for (let x = 0; x < W; x++) {
    let c = 0;
    for (let y = 0; y < H; y++) c += at(x, y);
    if (c > H * 0.55) cols.push(x);
  }
  return { rows, cols };
}

/** 한 축 팽창. stride로 가로/세로를 겸한다 */
function dilate1(m: Uint8Array, lines: number, len: number, lineStep: number, step: number, r: number): Uint8Array {
  const out = new Uint8Array(m.length);
  for (let l = 0; l < lines; l++) {
    let until = -1;
    for (let k = 0; k < len; k++) {
      const i = l * lineStep + k * step;
      if (k + r < len && m[i + r * step]) until = Math.max(until, k + 2 * r);
      if (k <= r && m[i]) until = Math.max(until, k + r);
      if (k <= until) out[i] = 1;
      if (k === 0) for (let j = 1; j < r && j < len; j++) if (m[i + j * step]) (out[i] = 1), (until = Math.max(until, j + r));
    }
  }
  return out;
}
const dilate = (m: Uint8Array, W: number, H: number, rx: number, ry: number) => dilate1(dilate1(m, H, W, W, 1, rx), W, H, 1, W, ry);

interface Comp {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  area: number;
}

function components(m: Uint8Array, W: number, H: number): Comp[] {
  const seen = new Uint8Array(m.length);
  const out: Comp[] = [];
  const stack: number[] = [];
  const visit = (i: number) => {
    if (m[i] && !seen[i]) {
      seen[i] = 1;
      stack.push(i);
    }
  };
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const c: Comp = { x0: W, y0: H, x1: 0, y1: 0, area: 0 };
    visit(s);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % W;
      const y = (i / W) | 0;
      c.area++;
      c.x0 = Math.min(c.x0, x);
      c.x1 = Math.max(c.x1, x);
      c.y0 = Math.min(c.y0, y);
      c.y1 = Math.max(c.y1, y);
      if (x > 0) visit(i - 1);
      if (x < W - 1) visit(i + 1);
      if (y > 0) visit(i - W);
      if (y < H - 1) visit(i + W);
    }
    out.push(c);
  }
  return out;
}

const boxArea = (c: Comp) => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1);
function interArea(a: Comp, b: Comp): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1;
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) + 1;
  return w > 0 && h > 0 ? w * h : 0;
}

/** 조각난 덩어리(모자, 무기 등)를 몸통에 합친다 */
function mergeParts(list: Comp[]): Comp[] {
  const a = [...list].sort((p, q) => boxArea(q) - boxArea(p));
  for (let i = 0; i < a.length; i++)
    for (let j = a.length - 1; j > i; j--) {
      if (interArea(a[i], a[j]) < boxArea(a[j]) * 0.45) continue;
      a[i] = { x0: Math.min(a[i].x0, a[j].x0), y0: Math.min(a[i].y0, a[j].y0), x1: Math.max(a[i].x1, a[j].x1), y1: Math.max(a[i].y1, a[j].y1), area: a[i].area + a[j].area };
      a.splice(j, 1);
    }
  return a;
}

/** 지나치게 넓은 덩어리는 세로로 비어 있는 골짜기에서 나눈다 */
function splitWide(c: Comp, m: Uint8Array, W: number, depth = 0): Comp[] {
  const w = c.x1 - c.x0 + 1;
  const h = c.y1 - c.y0 + 1;
  if (depth > 4 || w < h * 1.15) return [c];
  const prof = new Float32Array(w);
  for (let x = 0; x < w; x++) for (let y = c.y0; y <= c.y1; y++) prof[x] += m[y * W + c.x0 + x];
  let at = -1;
  let low = Infinity;
  for (let x = Math.round(w * 0.2); x < w * 0.8; x++) {
    const v = (prof[x - 1] ?? 0) + prof[x] + (prof[x + 1] ?? 0);
    if (v < low) {
      low = v;
      at = x;
    }
  }
  if (at < 1 || low / 3 > Math.min(Math.max(...prof.subarray(0, at)), Math.max(...prof.subarray(at))) * 0.3) return [c];
  const crop = (a: number, b: number): Comp => {
    const r: Comp = { x0: Infinity, y0: Infinity, x1: 0, y1: 0, area: 0 };
    for (let y = c.y0; y <= c.y1; y++)
      for (let x = a; x <= b; x++)
        if (m[y * W + x]) {
          r.area++;
          r.x0 = Math.min(r.x0, x);
          r.x1 = Math.max(r.x1, x);
          r.y0 = Math.min(r.y0, y);
          r.y1 = Math.max(r.y1, y);
        }
    return r;
  };
  return [crop(c.x0, c.x0 + at - 1), crop(c.x0 + at + 1, c.x1)].filter((p) => p.area > 0).flatMap((p) => splitWide(p, m, W, depth + 1));
}

/** 그림자나 선반 모서리가 옆으로 길게 끌려 나온 부분을 잘라 낸다 */
function trimThin(c: Comp, m: Uint8Array, W: number, r: number): Comp {
  const h = c.y1 - c.y0 + 1;
  const limit = Math.max(2 * r + 4, h * 0.14);
  const thin = (x: number) => {
    let k = 0;
    for (let y = c.y0; y <= c.y1; y++) k += m[y * W + x];
    return k <= limit;
  };
  let { x0, x1 } = c;
  while (x0 < x1 && thin(x0)) x0++;
  while (x1 > x0 && thin(x1)) x1--;
  // 창이나 깃발처럼 가는 소품까지 자르지 않도록 조금 되돌려 준다
  const w = c.x1 - c.x0 + 1;
  return x1 - x0 < w * 0.35 ? c : { ...c, x0: Math.max(c.x0, x0 - r), x1: Math.min(c.x1, x1 + r) };
}

/** 작은 쪽이 얼마나 가려지는가 */
const cover = (a: Detection, b: Detection) => {
  const i = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return i / Math.min(a.w * a.h, b.w * b.h);
};

/** 배경이 단순하면 첫 단계에서 끝난다. 결이 많은 사진은 기준을 높여 가며 다시 본다. 좌표는 입력 이미지 픽셀 기준. */
export function detectContours(img: RawImage, edges = edgeMap(img)): Detection[] {
  if (img.width < 24 || img.height < 24) return [];
  const kept: Detection[] = [];
  for (const [i, share] of [0.18, 0.1, 0.055].entries()) {
    for (const b of pass(img, edges, share)) {
      // 기준을 높인 단계는 나뭇결이나 그림자를 줍기 쉬워 더 엄하게 거른다
      if (i && b.confidence < 0.6) continue;
      const c = { ...b, confidence: Math.round(b.confidence * (1 - i * 0.18) * 100) / 100 };
      if (!kept.some((k) => cover(k, c) > 0.5)) kept.push(c);
    }
  }
  return kept.sort((a, b) => Math.round((a.y + a.h) / (img.height * 0.1)) - Math.round((b.y + b.h) / (img.height * 0.1)) || a.x - b.x).slice(0, 60);
}

function pass(img: RawImage, edges: Float32Array, share: number): Detection[] {
  const { width: W, height: H } = img;
  const t = threshold(edges, share);
  const mask = Uint8Array.from(edges, (v) => (v >= t ? 1 : 0));
  const { rows, cols } = structuralLines(mask, W, H);
  for (const y0 of rows) for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y0 + 1); y++) mask.fill(0, y * W, (y + 1) * W);
  for (const x0 of cols) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x0 + 1); x++) for (let y = 0; y < H; y++) mask[y * W + x] = 0;
  const r = Math.max(2, Math.round(Math.min(W, H) / 110));
  const fat = dilate(mask, W, H, r, r + 1);
  for (const y of rows) fat.fill(0, y * W, (y + 1) * W);
  const minArea = W * H * 0.0022;
  const parts = mergeParts(components(fat, W, H).filter((c) => c.area > minArea * 0.3)).flatMap((c) => splitWide(c, fat, W));
  return mergeParts(parts)
    .map((c) => trimThin(c, fat, W, r))
    .map((c) => {
      const x = Math.max(0, c.x0 + r - 1);
      const y = Math.max(0, c.y0 + r);
      return { x, y, w: Math.min(W, c.x1 - r + 2) - x, h: Math.min(H, c.y1 - r + 1) - y, fill: c.area / boxArea(c) };
    })
    .filter((b) => b.w > 5 && b.h > 8 && b.w * b.h > minArea && b.w < W * 0.7 && b.h < H * 0.92 && b.h / b.w > 0.28 && b.h / b.w < 7 && b.fill > 0.26)
    .map(({ fill, ...b }) => ({ ...b, confidence: Math.round(Math.min(0.95, 0.35 + fill * 0.45 + Math.min(0.2, ((b.w * b.h) / (W * H)) * 0.9)) * 100) / 100 }));
}

/** 단색에 가까운 배경을 가장자리에서부터 지워 알파 채널을 만든다 */
export function floodMatte({ data, width: W, height: H }: RawImage, tolerance = 34): Uint8Array {
  const dist = (a: number, b: number) => Math.abs(data[a * 3] - data[b * 3]) + Math.abs(data[a * 3 + 1] - data[b * 3 + 1]) + Math.abs(data[a * 3 + 2] - data[b * 3 + 2]);
  const bg = new Uint8Array(W * H);
  const stack: number[] = [];
  const border: number[] = [];
  for (let x = 0; x < W; x++) border.push(x);
  // 아래쪽 변은 피규어가 닿아 있기 쉬워 씨앗에서 뺀다
  for (let y = 1; y < H * 0.85; y++) border.push(y * W, y * W + W - 1);
  // 테두리에서 흔한 색만 배경으로 본다. 피규어가 테두리에 살짝 걸쳐 있어도 그 색까지 지우지 않는다.
  const bins = new Map<number, number[]>();
  for (const i of border) {
    const key = ((data[i * 3] >> 5) << 6) | ((data[i * 3 + 1] >> 5) << 3) | (data[i * 3 + 2] >> 5);
    const b = bins.get(key);
    if (b) b.push(i);
    else bins.set(key, [i]);
  }
  const common = [...bins.values()].filter((b) => b.length >= border.length * 0.08);
  const seeds = common.flat();
  const refs = common.flatMap((b) => [b[0], b[b.length >> 1], b[b.length - 1]]);
  const add = (i: number) => {
    if (bg[i]) return;
    bg[i] = 1;
    stack.push(i);
  };
  seeds.forEach(add);
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W;
    const step = (j: number) => {
      if (!bg[j] && dist(i, j) <= tolerance * 0.55 && refs.some((s) => dist(j, s) <= tolerance * 2)) add(j);
    };
    if (x > 0) step(i - 1);
    if (x < W - 1) step(i + 1);
    if (i >= W) step(i - W);
    if (i < W * (H - 1)) step(i + W);
  }
  const alpha = new Uint8Array(W * H);
  for (let i = 0; i < alpha.length; i++) {
    if (bg[i]) continue;
    const x = i % W;
    const edge = (x > 0 && bg[i - 1]) || (x < W - 1 && bg[i + 1]) || (i >= W && bg[i - W]) || (i < W * (H - 1) && bg[i + W]);
    alpha[i] = edge ? 150 : 255;
  }
  return alpha;
}
