import { artSize } from './art';
import { isCutout, type Figure } from './domain';

/** 재킷 색의 수. globals.css의 --cover-1 … --cover-7과 맞춘다. 0번은 작품을 적지 않은 것이 쓴다 */
export const COVERS = 7;

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * 작품마다 재킷 색을 하나씩 준다. 같은 작품은 언제나 같은 색이다.
 * 작품이 색보다 많아지기 전까지는 색이 겹치지 않게 옆 칸으로 비켜 준다.
 * later는 굿즈에만 있는 작품이다. 굿즈를 더해도 피규어의 재킷 색이 바뀌지 않게 이름만 보고 따로 정한다.
 */
export function assignCovers(series: Iterable<string>, later: Iterable<string> = []): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const s of [...new Set(series)].filter(Boolean).sort()) {
    let t = hash(s) % COVERS;
    for (let i = 0; i < COVERS && used.size < COVERS && used.has(t); i++) t = (t + 1) % COVERS;
    used.add(t);
    out.set(s, t + 1);
  }
  for (const s of later) if (s && !out.has(s)) out.set(s, (hash(s) % COVERS) + 1);
  return out;
}

export interface ObiPart { text: string; kind: 'ko' | 'up' | 'side' }
/** 띠지에 세로로 적을 글. size는 글자 크기(재킷 폭의 %), gap은 한글 사이를 좁히는 정도(em) */
export interface Obi { parts: ObiPart[]; size: number; gap: number }

const ROOM = 90; // 띠지에서 글이 쓸 수 있는 길이(재킷 폭의 %)
const KO = 1.45; // 함렛의 한글 한 자가 세로로 차지하는 길이(em). 넉넉해서 좁혀 쓴다
const [LOOSE, TIGHT] = [1.32, 1.12];
const [BIG, SMALL] = [5.6, 4.7];

/** 물음표와 느낌표, 두 자리 이하의 숫자는 세로쓰기에서 옆으로 눕지 않게 따로 떼어 바로 세운다(up) */
const partsOf = (t: string): ObiPart[] =>
  t.split(/([?!]{1,3}|(?<![\dA-Za-z.-])\d{1,2}(?![\dA-Za-z.-])|[가-힣ㄱ-ㆎ]+)/)
    .filter(Boolean)
    .map((text) => ({ text, kind: /^(?:[?!]+|\d{1,2})$/.test(text) ? 'up' : /^[가-힣ㄱ-ㆎ]/.test(text) ? 'ko' : 'side' }));
const oneChar = (c: string) => (c === ' ' ? 0.26 : /[a-z]/.test(c) ? 0.6 : /[A-Z]/.test(c) ? 0.9 : /\d/.test(c) ? 0.65 : /[ -~]/.test(c) ? 0.45 : 1);
/** [한글 글자 수, 나머지가 차지하는 길이(em)] */
const measure = (parts: ObiPart[]) => parts.reduce(([ko, rest], p) => (p.kind === 'ko' ? [ko + p.text.length, rest] : [ko, rest + (p.kind === 'up' ? 1 : [...p.text].reduce((n, c) => n + oneChar(c), 0))]), [0, 0]);

/**
 * 작품 이름을 띠지에 맞춘다. 길면 글자 사이를 먼저 좁히고, 그다음 글자를 줄인다.
 * 그래도 넘치면 되도록 낱말이 끝나는 곳에서 끊고 줄임표를 붙인다.
 */
export function obiOf(title: string): Obi {
  const text = title.replace(/,\s*/g, ' ').trim();
  const parts = partsOf(text);
  const [ko, rest] = measure(parts);
  const round = (v: number) => Math.floor(v * 100) / 100;
  const at = (size: number) => (ko ? round((ROOM / size - rest) / ko) : ko * TIGHT + rest <= ROOM / size ? LOOSE : 0);
  if (at(BIG) >= TIGHT) return { parts, size: BIG, gap: round(Math.min(LOOSE, at(BIG)) - KO) };
  const size = round(ROOM / (ko * TIGHT + rest));
  if (size >= SMALL) return { parts, size, gap: round(TIGHT - KO) };
  const end: ObiPart = { text: '⋮', kind: 'up' };
  const fits = (t: string) => { const [k, r] = measure(partsOf(t)); return (k * TIGHT + r + 1) * SMALL <= ROOM; };
  let cut = '';
  for (const c of text) { if (!fits(cut + c)) break; cut += c; }
  const word = text[cut.length] === ' ' ? cut.length : cut.lastIndexOf(' ');
  if (word >= cut.length * 0.6) cut = cut.slice(0, word);
  return { parts: [...partsOf(cut.trimEnd()), end], size: SMALL, gap: round(TIGHT - KO) };
}

type Shape = Pick<Figure, 'image' | 'imageW' | 'imageH' | 'art' | 'category'>;

/** 사진이나 그림이 있는지. 없으면 재킷은 글자 표지가 된다 */
export const hasPicture = (f: Pick<Figure, 'image' | 'art'>) => !!(f.image || f.art);
/** 여러 장 가운데 몇 장만 보일 때 사진이 있는 것을 앞세운다. 나머지 순서는 그대로 둔다 */
export const picturesFirst = <T extends Pick<Figure, 'image' | 'art'>>(list: T[]): T[] => [...list.filter(hasPicture), ...list.filter((f) => !hasPicture(f))];

/** 그림의 가로/세로. 크기를 모르는 것은 분류별 빈 그림의 비율로 본다 */
export function aspectOf(f: Shape): number {
  if (f.image && f.imageW && f.imageH) return f.imageW / f.imageH;
  const s = f.art ? artSize(f.art) : null;
  if (s) return s.w / s.h;
  return f.category === 'sd' ? 0.55 : f.category === 'kit' || f.category === 'action' ? 0.59 : f.category === 'goods' || f.category === 'etc' ? 0.84 : 0.38;
}

/**
 * 정사각 재킷 안에 피규어를 어떻게 놓을지. h는 재킷 한 변에 대한 그림 높이다.
 * 키가 큰 것은 얼굴이 보이도록 위를 맞추고 아래를 자른다. 넓적한 것은 통째로 바닥에 세운다.
 * 배경이 있는 사진은 재킷을 가득 채운다.
 */
export function coverFit(f: Shape): { kind: 'photo' } | { kind: 'bust' | 'whole'; h: number } {
  if (!isCutout(f)) return { kind: 'photo' };
  const a = aspectOf(f);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  // 데포르메는 머리가 커서 조금만 자른다
  if (a < 0.7) return { kind: 'bust', h: round(Math.min(a < 0.5 && f.category !== 'sd' ? 1.62 : 1.22, 0.82 / a)) };
  return { kind: 'whole', h: round(Math.min(0.86, 0.8 / a)) };
}
