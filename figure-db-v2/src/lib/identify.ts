import type { IdentifyHit } from '@/providers/types';
import { parseCategory } from './io';

const isHttp = (v: string) => /^https?:\/\/[^\s]+$/i.test(v);
/** v1이 쓰는 분류 가운데 parseCategory가 모르는 굿즈 */
const GOODS = new Set(['누이', '책', '블루레이', '음악 앨범', '옷']);

/** 제품명에 적힌 스케일. 날짜(2026/12/24)나 1/1 같은 비율은 스케일이 아니다. */
export function scaleIn(title: string): string {
  const m = /(?:^|[^\d/])1\s?[/／]\s?(\d{1,3})(?![\d/])/.exec(title);
  return m && Number(m[1]) >= 2 ? `1/${m[1]}` : '';
}

/** 외부에서 온 후보 하나를 입력 칸에 넣을 수 있는 모양으로. 제품명이 없으면 버린다. */
export function toHit(raw: unknown): IdentifyHit | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const s = (k: string, max: number) => (typeof o[k] === 'string' ? o[k].replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const name = s('title', 200);
  if (!name) return null;
  const type = s('inferred_type', 60);
  const url = s('url', 2001);
  const thumb = s('thumbnail', 4000);
  const { category, subtype } = GOODS.has(type) ? { category: 'goods' as const, subtype: type } : parseCategory(type);
  return { name, character: s('character_ko', 100), series: s('series_ko', 100), category, subtype, scale: scaleIn(name), refUrl: isHttp(url) && url.length <= 2000 ? url : '', site: s('source_domain', 100), thumbnail: isHttp(thumb) ? thumb : null };
}
