/** 한 장짜리 쇼케이스 카드. 문자열로 SVG를 만들어 미리보기와 다운로드가 완전히 같은 그림을 쓴다. */
export interface ShowItem {
  id: string;
  href: string;
  /** 가로/세로 */
  aspect: number;
  /** cm */
  height: number;
  name: string;
  photo: boolean;
}
export interface ShowOptions {
  title: string;
  owner: string;
  message: string;
  facts: { label: string; value: string }[];
  format: 'portrait' | 'landscape' | 'square';
  theme: 'day' | 'night';
  names: boolean;
}

export const FORMATS = { portrait: { w: 1080, h: 1350, label: '세로 4:5' }, square: { w: 1080, h: 1080, label: '정사각' }, landscape: { w: 1600, h: 900, label: '가로 16:9' } } as const;
const THEME = {
  day: { wall: '#eef2f6', case0: '#fbfcfe', case1: '#d6e0e9', ink: '#012b55', ink2: '#48607a', shelf0: '#f1f7fb', shelf1: '#92b0c5', frame: '#33414f', glow: 0.95, glowColor: '#ffffff', shadow: 0.2, line: '#cbd5e1' },
  night: { wall: '#0b111a', case0: '#475768', case1: '#1c2733', ink: '#eef2f6', ink2: '#a9bbcd', shelf0: '#dcebf5', shelf1: '#64829a', frame: '#070b11', glow: 0.5, glowColor: '#fff3d6', shadow: 0.42, line: '#37475a' },
};

export const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** 글꼴을 재지 않고 어림한 폭(em). 한글·한자는 1, 나머지는 0.56 */
const emWidth = (s: string) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 0.96 : 0.56), 0);
export function clip(s: string, px: number, size: number): string {
  if (emWidth(s) * size <= px) return s;
  let out = '';
  for (const c of s) {
    if ((emWidth(out + c) + 0.6) * size > px) break;
    out += c;
  }
  return `${out.trimEnd()}…`;
}

export interface Row {
  items: ShowItem[];
  /** 이 줄에서 가장 큰 키(cm) */
  tall: number;
}

/** 모두 같은 축척을 유지하면서 가장 크게 보이는 줄 수를 고른다 */
export function layoutRows(items: ShowItem[], width: number, height: number, gapPx: number, rowExtra: number): { rows: Row[]; scale: number } {
  const sorted = [...items].sort((a, b) => b.height - a.height);
  let best = { rows: [] as Row[], scale: 0 };
  for (let n = 1; n <= Math.min(5, sorted.length); n++) {
    // 폭 합이 고르게 나뉘도록 끊는다
    const total = sorted.reduce((s, i) => s + i.height * i.aspect, 0);
    const rows: ShowItem[][] = Array.from({ length: n }, () => []);
    let acc = 0;
    for (const [k, it] of sorted.entries()) {
      const w = it.height * it.aspect;
      const r = Math.min(n - 1, Math.floor(((acc + w / 2) / total) * n));
      // 뒤쪽 줄이 비지 않게 한다
      rows[Math.max(r, n - (sorted.length - k))].push(it);
      acc += w;
    }
    const made = rows.filter((r) => r.length).map((r) => ({ items: r, tall: Math.max(...r.map((i) => i.height)) }));
    const scale = Math.min((height - made.length * rowExtra) / made.reduce((s, r) => s + r.tall, 0), ...made.map((r) => (width - gapPx * (r.items.length + 1)) / r.items.reduce((s, i) => s + i.height * i.aspect, 0)));
    if (scale > best.scale) best = { rows: made, scale };
  }
  return best;
}

export function showcaseSvg(items: ShowItem[], o: ShowOptions, fontCss = ''): string {
  const { w: W, h: H } = FORMATS[o.format];
  const T = THEME[o.theme];
  const m = 64;
  const land = o.format === 'landscape';
  const text = (x: number, y: number, s: string, size: number, fill: string, weight = 500, anchor = 'start') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${xml(s)}</text>`;

  // 글 영역: 가로형은 왼쪽 단, 나머지는 위쪽
  const colW = land ? 400 : W - m * 2;
  const ts = land ? 54 : 62;
  let head = '';
  let y = land ? 128 : 118;
  head += text(m, y, clip(o.title || '나의 진열장', colW, ts), ts, T.ink, 700);
  y += 46;
  if (o.message.trim()) {
    head += text(m, y, clip(o.message.trim(), colW, 25), 25, T.ink2, 400);
    y += 42;
  }
  const facts = o.facts.slice(0, land ? 5 : 4);
  if (land) {
    y += 22;
    for (const f of facts) {
      head += `<path d="M${m} ${y}H${m + colW}" stroke="${T.line}" stroke-width="1.5"/>` + text(m, y + 42, f.label, 23, T.ink2, 400) + text(m + colW, y + 43, clip(f.value, colW - emWidth(f.label) * 23 - 24, 28), 28, T.ink, 700, 'end');
      y += 64;
    }
  }
  const footY = H - 52;
  if (!land) {
    const step = colW / Math.max(1, facts.length);
    facts.forEach((f, i) => (head += text(m + step * i, footY - 38, clip(f.value, step - 20, 36), 36, T.ink, 700) + text(m + step * i, footY, clip(f.label, step - 20, 21), 21, T.ink2, 400)));
  }
  head += text(land ? m : W - m, land ? H - 62 : 60, o.owner ? `${clip(o.owner, 260, 20)}, Figure-DB` : 'Figure-DB', 20, T.ink2, 500, land ? 'start' : 'end');

  // 진열장
  const cx = land ? m + colW + 60 : m;
  const cy = land ? 58 : y + 4;
  const cw = W - m - cx + (land ? 6 : 0);
  const ch = (land ? H - 58 : footY - 100) - cy;
  const F = 14;
  const BOARD = 12;
  const nameH = o.names ? 40 : 14;
  const ix = cx + F;
  const iy = cy + F;
  const iw = cw - F * 2;
  const ih = ch - F * 2;
  const { rows, scale } = layoutRows(items, iw - 24, ih, 26, BOARD + nameH + 30);
  const spare = rows.length ? (ih - rows.reduce((s, r) => s + r.tall * scale + BOARD, 0)) / rows.length : 0;
  let ry = iy;
  let body = '';
  for (const r of rows) {
    const rh = r.tall * scale + spare;
    const base = ry + rh;
    body += `<rect x="${ix}" y="${ry.toFixed(1)}" width="${iw}" height="${rh.toFixed(1)}" fill="url(#case)"/><rect x="${ix}" y="${ry.toFixed(1)}" width="${iw}" height="${rh.toFixed(1)}" fill="url(#led)"/>`;
    const sum = r.items.reduce((s, i) => s + i.height * i.aspect * scale, 0);
    const gap = (iw - sum) / (r.items.length + 1);
    let x = ix + gap;
    const feet = base - nameH - 2;
    for (const i of r.items) {
      const fh = i.height * scale;
      const fw = fh * i.aspect;
      body += `<ellipse cx="${(x + fw / 2 + 6).toFixed(1)}" cy="${(feet - 2).toFixed(1)}" rx="${(fw * 0.48).toFixed(1)}" ry="9" fill="#000" opacity="${T.shadow}" filter="url(#soft)"/>`;
      if (i.photo) body += `<rect x="${(x - 6).toFixed(1)}" y="${(feet - fh - 6).toFixed(1)}" width="${(fw + 12).toFixed(1)}" height="${(fh + 12).toFixed(1)}" fill="#fff"/>`;
      body += `<image data-id="${xml(i.id)}" href="${xml(i.href)}" x="${x.toFixed(1)}" y="${(feet - fh).toFixed(1)}" width="${fw.toFixed(1)}" height="${fh.toFixed(1)}" preserveAspectRatio="xMidYMax meet"/>`;
      if (o.names) body += text(x + fw / 2, base - 12, clip(i.name, fw + gap * 0.9, 21), 21, T.ink, 600, 'middle');
      x += fw + gap;
    }
    body += `<rect x="${ix - 4}" y="${base.toFixed(1)}" width="${iw + 8}" height="${BOARD}" fill="url(#board)"/>`;
    ry = base + BOARD;
  }
  if (!items.length) body = `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="url(#case)"/><rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="url(#led)"/>`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="'Hahmlet Variable', 'Nanum Myeongjo', serif"><title>${xml(o.title || '나의 진열장')}</title>` +
    `<defs>${fontCss ? `<style>${fontCss}</style>` : ''}<linearGradient id="case" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.case0}"/><stop offset="1" stop-color="${T.case1}"/></linearGradient>` +
    `<radialGradient id="led" cx=".5" cy="0" r=".85"><stop offset="0" stop-color="${T.glowColor}" stop-opacity="${T.glow}"/><stop offset="1" stop-color="${T.glowColor}" stop-opacity="0"/></radialGradient>` +
    `<linearGradient id="board" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.shelf0}"/><stop offset="1" stop-color="${T.shelf1}"/></linearGradient><filter id="soft" x="-30%" y="-200%" width="160%" height="500%"><feGaussianBlur stdDeviation="6"/></filter></defs>` +
    `<rect width="${W}" height="${H}" fill="${T.wall}"/><rect x="${cx}" y="${cy.toFixed(1)}" width="${cw}" height="${ch.toFixed(1)}" rx="4" fill="${T.frame}"/>${body}${head}</svg>`
  );
}
