import { human, type HumanSpec } from './human';
import { chibi, creature, mecha, placeholder, type ChibiSpec, type CreatureSpec, type MechaSpec } from './others';

export type ArtSpec = HumanSpec | ChibiSpec | MechaSpec | CreatureSpec;

/** 전부 이 프로젝트를 위해 만든 오리지널 캐릭터다. 실존 작품과 무관하다. */
export const ART: Record<string, ArtSpec> = {
  serena: { kind: 'human', title: '세레나', hair: 'long', hairColor: '#8fb7b0', eye: '#d08a2e', outfit: 'dress', main: '#2f4a57', sub: '#f1ead9', accent: '#d9a441', prop: 'staff', gear: 'witch', base: '#cfd9d4' },
  rowen: { kind: 'human', title: '로웬', hair: 'pony', hairColor: '#c8553d', eye: '#3f8f6b', outfit: 'armor', main: '#dbe1e3', sub: '#3c4852', accent: '#2f7e6d', prop: 'spear', gear: 'none', base: '#8d9a8a' },
  mir: { kind: 'creature', title: '유리룡 미르', type: 'dragon', main: '#5fae9b', sub: '#f3ead0', accent: '#e07a4b', base: '#dfe5df' },
  kai: { kind: 'human', title: '카이', hair: 'spiky', hairColor: '#31475e', eye: '#e2a02f', outfit: 'coat', main: '#e3b23c', sub: '#2b343d', accent: '#e9eef0', prop: 'none', gear: 'headphone', base: '#39434b' },
  yuzu: { kind: 'human', title: '유즈', hair: 'bob', hairColor: '#e9e2d3', eye: '#cf4f63', outfit: 'tech', main: '#3f6e8c', sub: '#23303a', accent: '#f2c14e', prop: 'drone', gear: 'none', base: '#39434b' },
  hound: { kind: 'mecha', title: 'VX-07 하운드', type: 'hound', main: '#e8e4da', sub: '#4d6a7c', accent: '#d9652b', glow: '#7fe3e0', base: '#39434b' },
  haru: { kind: 'chibi', title: '하루', hair: 'bob', hairColor: '#f0c8a0', eye: '#b2503f', main: '#d9534f', sub: '#fff4e3', accent: '#34495e', gear: 'bunny', prop: 'bag', base: '#f0e6d2' },
  dan: { kind: 'chibi', title: '단', hair: 'spiky', hairColor: '#5b4438', eye: '#3c7a5e', main: '#d49a3a', sub: '#e9dfca', accent: '#2f6b54', gear: 'cap', prop: 'letter', base: '#f0e6d2' },
  tori: { kind: 'creature', title: '토리', type: 'rabbit', main: '#f4eee4', sub: '#fffaf2', accent: '#c94f45', base: '#d7c29a' },
  gran: { kind: 'mecha', title: '그란 MK-II', type: 'hero', main: '#eceee6', sub: '#1f6a70', accent: '#ea8a2e', glow: '#8fe0c8', base: '#5a646b' },
  granDesert: { kind: 'mecha', title: '그란 사막 중장형', type: 'heavy', main: '#c9ab78', sub: '#7a6a4d', accent: '#8f4a2f', glow: '#e9774a', base: '#d6c8a8' },
  nagi: { kind: 'human', title: '나기', hair: 'braid', hairColor: '#4a3a3a', eye: '#3a83a8', outfit: 'sundress', main: '#fbfaf5', sub: '#5aa3c4', accent: '#e9695a', prop: 'none', gear: 'straw', base: '#ecd9a9', flip: true },
  parang: { kind: 'chibi', title: '파랑', hair: 'long', hairColor: '#4b7fa6', eye: '#2f5b86', main: '#f7fafc', sub: '#f7fafc', accent: '#2f5b86', gear: 'sailor', prop: 'fish', base: '#ecd9a9' },
  mochi: { kind: 'creature', title: '고래 모찌', type: 'whale', main: '#5b8fb2', sub: '#f4f6f1', accent: '#d9534f', base: '#ecd9a9' },
  ria: { kind: 'human', title: '리아', hair: 'twin', hairColor: '#e6c25f', eye: '#8a3f5f', outfit: 'dress', main: '#7a2f45', sub: '#f6e9e2', accent: '#2c2430', prop: 'violin', gear: 'ribbon', base: '#4b3a3f' },
  setsu: { kind: 'human', title: '세츠', hair: 'long', hairColor: '#2d2a35', eye: '#b5474f', outfit: 'hanbok', main: '#f0d9d0', sub: '#4d6b8a', accent: '#c4454d', prop: 'umbrella', gear: 'pin', base: '#c8cfd4' },
  riaMini: { kind: 'chibi', title: '리아', hair: 'twin', hairColor: '#e6c25f', eye: '#8a3f5f', main: '#7a2f45', sub: '#f6e9e2', accent: '#2c2430', gear: 'ribbon', prop: 'violin', base: '#e4dadd' },
};

export const PLACEHOLDERS = ['scale', 'sd', 'kit', 'prize', 'goods'] as const;

/** 여백을 뺀 실제 그림 영역 [x, y, w, h]. 선반에 정확히 세우고 cm 비율을 맞추는 데 쓴다. */
const CROP: Record<string, [number, number, number, number]> = {
  'serena': [55, 6, 165, 442],
  'rowen': [55, -2, 184, 450],
  'mir': [11, 4, 282, 269],
  'kai': [55, 34, 150, 414],
  'yuzu': [55, 49, 194, 399],
  'hound': [13, 16, 278, 239],
  'haru': [36, 5, 128, 278],
  'dan': [24, -2, 159, 253],
  'tori': [27, -1, 138, 245],
  'gran': [15, 8, 287, 368],
  'granDesert': [31, 6, 239, 370],
  'nagi': [55, 40, 150, 407],
  'parang': [31, 1, 164, 242],
  'mochi': [19, -6, 284, 216],
  'ria': [49, 49, 162, 399],
  'setsu': [53, -5, 200, 452],
  'riaMini': [6, 16, 188, 227],
  'blank-scale': [55, 54, 150, 394],
  'blank-sd': [41, 28, 118, 215],
  'blank-kit': [51, 40, 198, 336],
  'blank-goods': [17, 16, 186, 222],
};

const cache = new Map<string, string>();

export function renderArt(key: string): string | null {
  const hit = cache.get(key);
  if (hit) return hit;
  let out: string | null = null;
  if (key.startsWith('blank-')) {
    const k = key.slice(6) as (typeof PLACEHOLDERS)[number];
    if (PLACEHOLDERS.includes(k)) out = placeholder(k);
  } else if (Object.hasOwn(ART, key)) {
    const s = ART[key];
    out = s.kind === 'human' ? human(s) : s.kind === 'chibi' ? chibi(s) : s.kind === 'mecha' ? mecha(s) : creature(s);
  }
  const c = CROP[key === 'blank-prize' ? 'blank-scale' : key];
  if (out && c)
    out = out.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${c.join(' ')}" width="${c[2] * 2}" height="${c[3] * 2}"`);
  if (out) cache.set(key, out);
  return out;
}

export function artSize(key: string): { w: number; h: number } | null {
  const m = renderArt(key)?.match(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}
