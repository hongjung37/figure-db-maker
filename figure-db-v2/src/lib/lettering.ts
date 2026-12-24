import { hash } from './cover';
import { displayName, type Figure } from './domain';

/**
 * 사진도 그림도 없는 피규어의 재킷. 이름을 크게 앉힌 글자 표지로 그린다.
 * foot 아래에 크게, head 위에 크게, tower 한 글자씩 쌓기, echo 이름을 가득 찍고 하나만 또렷하게,
 * disc 음반 앞에, ghost 이름의 한 글자를 크게 깔고 그 앞에
 */
export const LETTER_LAYOUTS = ['foot', 'head', 'disc', 'ghost', 'tower', 'echo'] as const;
export type LetterLayout = (typeof LETTER_LAYOUTS)[number];
/** 바탕. base 작품 색, deep 어두운 작품 색, paper 띠지 색 종이 */
export const LETTER_GROUNDS = ['base', 'deep', 'paper'] as const;
export interface Lettering {
  layout: LetterLayout;
  ground: (typeof LETTER_GROUNDS)[number];
  /** 오른쪽에 맞춘다 */
  right: boolean;
  lines: string[];
  /** 글자 크기(재킷 폭의 %) */
  size: number;
  /** 아주 작은 재킷에 이름 대신 넣는 첫 글자 */
  mono: string;
  /** ghost에서 크게 까는 글자 */
  ghost: string;
  /** 아래에 작게 적는 제조사와 스케일. 적지 않은 피규어면 비어 있다 */
  credit: string;
  /** echo에서 또렷한 줄의 자리와 줄 수, 한 줄에 되풀이하는 수 */
  row: number;
  rows: number;
  repeat: number;
  /** 오른쪽에 맞춘 echo는 한 줄 걸러 반 칸(em)씩 엇갈린다. 폭을 다 쓰는 이름도 왼쪽 맞춤과 달라 보인다 */
  shift: number;
}

/** 이름이 들어가는 칸의 한 변(재킷 폭의 %). 아래는 제조사와 예약중 같은 표시의 자리로 비운다 */
export const LETTER_BOX = 78;
const MIN = 9;
/** 이보다 작아져야 낱말 가운데를 끊는다. 로마자 낱말은 끊으면 읽기 어려워 끝까지 줄여 본다 */
const breakAt = (word: string) => (/[A-Za-z]/.test(word) ? MIN : 13);
const TRACK = 0.04; // CSS의 letter-spacing과 맞춘다

/** SUIT 900에서 글자가 차지하는 폭(em). 모르는 글자는 넉넉하게 본다 */
const widthOf = (c: string) => (/[가-힣ㄱ-ㆎ]/.test(c) ? 0.87 : c === ' ' ? 0.23 : /[iljI.,'!|:;·]/.test(c) ? 0.33 : /[mwM]/.test(c) ? 0.95 : /[a-z]/.test(c) ? 0.62 : c === 'W' ? 1.15 : /[A-Z]/.test(c) ? 0.84 : /\d/.test(c) ? 0.67 : /[ -~]/.test(c) ? 0.6 : 1);
export const letterWidth = (t: string) => [...t].reduce((n, c) => n + widthOf(c) - TRACK, 0);

/** 폭 max(em)에 맞춰 줄을 나눈다. 낱말이 통째로 안 들어가면 글자가 충분히 작아진 뒤에만 비슷한 길이로 끊는다 */
function wrap(text: string, size: number, box: number): string[] | null {
  const max = box / size;
  const lines: string[] = [];
  // 일본어 이름의 가운뎃점 뒤에서도 줄을 바꿀 수 있다
  for (const token of text.match(/ ?[^ ・·]+[・·]*|[・·]+/g) ?? [text]) {
    const word = token.trimStart();
    const last = lines.at(-1);
    if (last !== undefined && letterWidth(last + token) <= max) { lines[lines.length - 1] = last + token; continue; }
    if (letterWidth(word) <= max) { lines.push(word); continue; }
    if (size > breakAt(word)) return null;
    const chars = [...word];
    let parts = Math.ceil(letterWidth(word) / max);
    let cut: string[];
    do {
      const n = Math.ceil(chars.length / parts++);
      cut = Array.from({ length: Math.ceil(chars.length / n) }, (_, i) => chars.slice(i * n, (i + 1) * n).join(''));
    } while (cut.some((s) => letterWidth(s) > max) && parts <= chars.length);
    lines.push(...cut);
  }
  return lines;
}

/** 칸 안에서 가장 크게 앉힌다. 끝내 넘치면 줄임표로 끝낸다 */
export function fitLetters(name: string, biggest: number, box = LETTER_BOX): { lines: string[]; size: number } {
  for (let size = biggest; size >= MIN; size -= 0.5) {
    const lines = wrap(name, size, box);
    if (lines && lines.length * size <= box) return { lines, size };
  }
  const max = box / MIN;
  const lines = wrap(name, MIN, box)!.slice(0, Math.floor(max));
  let end = lines.pop()!;
  while (letterWidth(`${end}…`) > max) end = [...end].slice(0, -1).join('');
  return { lines: [...lines, `${end}…`], size: MIN };
}

const monoOf = (name: string) => {
  const word = name.match(/[\p{L}\p{N}]+/u)?.[0] ?? name;
  // 2B, C2처럼 짧은 이름은 통째로
  return /^[\dA-Za-z]{2}$/.test(word) ? word : [...word][0];
};

type Lettered = Pick<Figure, 'name' | 'character'> & Partial<Pick<Figure, 'id' | 'manufacturer' | 'scale'>>;

/**
 * 모양은 피규어의 id로만 정한다. 같은 이름이 나란히 있어도 서로 달라 보이고,
 * 다른 피규어를 더하거나 지우거나 공유 화면에 일부만 실어도 한 피규어는 언제나 같은 모양이다.
 */
export function letteringOf(f: Lettered): Lettering {
  const name = displayName(f).trim().replace(/\s+/g, ' ');
  const id = f.id ?? name;
  const pick = (what: string, n: number) => hash(`${what} ${id}`) % n;
  const width = letterWidth(name);
  const chars = [...name];
  const echo = Math.floor(Math.min(24, LETTER_BOX / width) * 100) / 100;
  const can = LETTER_LAYOUTS.filter((l) =>
    l === 'ghost' ? chars.length > 1
    : l === 'tower' ? chars.length > 1 && chars.length < 5 && chars.every((c) => widthOf(c) > 0.8 && !/[A-Za-z]/.test(c))
    : l === 'echo' ? echo >= 15
    : true);
  const layout = can[pick('짜임', can.length)];
  const letters = chars.filter((c) => /[\p{L}\p{N}]/u.test(c));
  const base = {
    layout,
    ground: LETTER_GROUNDS[pick('바탕', LETTER_GROUNDS.length)],
    right: pick('쪽', 2) === 1,
    mono: monoOf(name),
    ghost: letters.length ? letters[pick('글자', letters.length)] : chars[0],
    credit: [f.manufacturer, f.scale].filter(Boolean).join(' '),
    row: 0, rows: 0, repeat: 0, shift: 0,
  };
  if (layout === 'tower') return { ...base, lines: chars, size: Math.min(39, LETTER_BOX / chars.length) };
  if (layout === 'echo') {
    const rows = Math.floor(LETTER_BOX / echo);
    return { ...base, lines: [name], size: echo, rows, row: pick('줄', rows), repeat: Math.ceil(88 / echo / (width + 0.3)) + 1, shift: base.right ? Math.round((width + 0.2) * 50) / 100 : 0 };
  }
  return { ...base, ...fitLetters(name, layout === 'ghost' ? 25 : layout === 'disc' ? 34 : 56) };
}
