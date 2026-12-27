import Papa from 'papaparse';
import { CATEGORIES, CATEGORY_LABEL, STATUS_LABEL, STATUSES, type Category, type Figure, type FigureView, type Status } from './domain';
import { norm } from './text';
import { figureCreate, firstIssue, isRealDate } from './validate';

type FieldType = 'text' | 'money' | 'cm' | 'date' | 'status' | 'category' | 'bool' | 'rating' | 'year' | 'count';

export interface FieldDef {
  key: keyof Figure;
  label: string;
  type: FieldType;
  /** 자동 매핑에 쓰는 다른 이름들 */
  alias: string[];
}

/** 순서가 곧 CSV 열 순서다 */
export const FIELDS: FieldDef[] = [
  { key: 'name', label: '제품명', type: 'text', alias: ['name', 'title', 'product', 'product_title', '상품명', '이름', '품명'] },
  { key: 'character', label: '캐릭터', type: 'text', alias: ['character', 'character_name', '유형', '캐릭터명'] },
  { key: 'series', label: '작품', type: 'text', alias: ['series', 'series_name', '관련 작품', '작품명', '시리즈', 'anime', 'origin'] },
  { key: 'manufacturer', label: '제조사', type: 'text', alias: ['manufacturer', 'maker', 'brand', '메이커', '브랜드', '회사'] },
  { key: 'category', label: '분류', type: 'category', alias: ['category', 'item_type', '종류', '카테고리', 'type'] },
  { key: 'subtype', label: '세부 종류', type: 'text', alias: ['subtype'] },
  { key: 'scale', label: '스케일', type: 'text', alias: ['scale', '비율'] },
  { key: 'genre', label: '장르', type: 'text', alias: ['genre'] },
  { key: 'status', label: '상태', type: 'status', alias: ['status', 'collection_status', '소장 상태', '보유 상태'] },
  { key: 'height', label: '높이(cm)', type: 'cm', alias: ['height', '높이', '키', '전고'] },
  { key: 'width', label: '폭(cm)', type: 'cm', alias: ['width', '폭', '가로', '너비'] },
  { key: 'depth', label: '깊이(cm)', type: 'cm', alias: ['depth', '깊이', '세로'] },
  { key: 'shop', label: '구매처', type: 'text', alias: ['shop', 'store', '구입처', '판매처', '쇼핑몰'] },
  { key: 'purchaseDate', label: '구매일', type: 'date', alias: ['purchasedate', 'purchase_date', '구입일', '구매날짜', '구매연도', 'purchase_year', '구매년도'] },
  { key: 'releaseDate', label: '발매일', type: 'date', alias: ['releasedate', 'release_date', '출시일', '발매월'] },
  { key: 'quantity', label: '수량', type: 'count', alias: ['quantity', 'qty', '개수', '갯수'] },
  { key: 'price', label: '구매가', type: 'money', alias: ['price', 'purchase_price', '산 가격', '가격', '구입가', '구매가격', '금액'] },
  { key: 'estimate', label: '추정가', type: 'money', alias: ['estimate', 'market_price', '시세', '현재가', '현재 추정가'] },
  { key: 'soldPrice', label: '판매가', type: 'money', alias: ['soldprice', 'sold_price', '판 가격'] },
  { key: 'soldDate', label: '판매일', type: 'date', alias: ['solddate', 'sold_date'] },
  { key: 'hasBox', label: '박스', type: 'bool', alias: ['hasbox', 'has_box', '박스 유무', '박스유무', 'box'] },
  { key: 'rating', label: '평점', type: 'rating', alias: ['rating', '별점', '점수'] },
  { key: 'note', label: '메모', type: 'text', alias: ['note', 'memo', '비고', '노트'] },
  { key: 'refUrl', label: '참고 링크', type: 'text', alias: ['refurl', 'reference_url', 'url', '링크'] },
  { key: 'location', label: '위치', type: 'text', alias: ['location', 'shelf_location', '보관 위치', '진열 위치'] },
  { key: 'selection', label: '선택', type: 'text', alias: ['selection', 'selection_flag'] },
];
const FIELD = new Map(FIELDS.map((f) => [f.key, f]));

/** 기존 Figure-DB(v1)의 CSV 열. 이름과 순서를 바꾸면 안 된다. */
export const LEGACY_HEADERS = ['유형', '대분류', '종류', '장르', '관련 작품', '상태', '선택', '구매연도', '산 가격', '위치', '제품명', '참고 링크', '썸네일'];

export type Mapping = Record<string, keyof Figure | null>;

export function autoMap(headers: string[]): Mapping {
  const used = new Set<string>();
  const out: Mapping = {};
  for (const exact of [true, false])
    for (const h of headers) {
      if (out[h]) continue;
      const n = norm(h);
      const hit = FIELDS.find((f) => !used.has(f.key) && (exact ? norm(f.label) === n || norm(f.key) === n : f.alias.some((a) => norm(a) === n)));
      out[h] = hit?.key ?? null;
      if (hit) used.add(hit.key);
    }
  return out;
}

const PHOTO_HEADERS = ['썸네일', '사진 주소', '이미지 주소', 'thumbnail', 'thumbnail_url', 'image_url', 'photo_url'].map(norm);
/** 외부 사진 주소가 든 열. 피규어의 칸이 아니라서 열 맞추기에는 나오지 않고, 내려받을지 따로 묻는다. */
export const photoColumn = (headers: string[]) => headers.find((h) => PHOTO_HEADERS.includes(norm(h))) ?? null;

export const isLegacyCsv = (headers: string[]) => ['유형', '종류', '관련 작품', '산 가격'].every((h) => headers.includes(h));

// ───────────── 값 해석

export function parseMoney(raw: string): number | null | undefined {
  let s = raw.normalize('NFKC').replace(/[\s,원₩￦\\]|KRW/gi, '');
  if (!s) return null;
  let mul = 1;
  if (s.endsWith('만')) {
    mul = 10000;
    s = s.slice(0, -1);
  }
  if (!/^-?\d+(\.\d+)?$/.test(s)) return undefined;
  return Math.round(Number(s) * mul);
}

export function parseDate(raw: string): { value: string | null; partial?: 'year' | 'month' } | undefined {
  const s = raw.normalize('NFKC').trim();
  if (!s) return { value: null };
  const p2 = (v: string) => v.padStart(2, '0');
  // 기존 Figure-DB의 구매연도에는 '2021이전'도 있다
  let m = s.match(/^(\d{4})\s*년?\s*(?:이전)?$/);
  if (m) return { value: `${m[1]}-01-01`, partial: 'year' };
  m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*월?$/);
  if (m) return isRealDate(`${m[1]}-${p2(m[2])}-01`) ? { value: `${m[1]}-${p2(m[2])}-01`, partial: 'month' } : undefined;
  m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[일.]?(?:[T\s].*)?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return undefined;
  const iso = `${m[1]}-${p2(m[2])}-${p2(m[3])}`;
  return isRealDate(iso) ? { value: iso } : undefined;
}

export function parseStatus(raw: string): Status | undefined {
  const n = norm(raw);
  if (!raw.trim()) return 'owned';
  if ((STATUSES as readonly string[]).includes(n)) return n as Status;
  if (/^(보유|소장|구매완료|own)/.test(n)) return 'owned';
  if (/^(예약|선주문|pre)/.test(n)) return 'preorder';
  if (/^(위시|찜|희망|구매예정|wish)/.test(n)) return 'wish';
  if (/^(판매|처분|매각|양도|sold)/.test(n)) return 'sold';
  return undefined;
}

/** 모르는 종류는 기타로 두고 원문을 '세부 종류'에 남긴다 */
export function parseCategory(raw: string): { category: Category; subtype: string } {
  const n = norm(raw);
  const known = CATEGORIES.find((c) => c === n || norm(CATEGORY_LABEL[c]) === n);
  if (!n) return { category: 'etc', subtype: '' };
  if (known) return { category: known, subtype: '' };
  if (/스케일|scale/.test(n)) return { category: 'scale', subtype: '' };
  if (/넨도|데포르메|sd|미니|가챠|캡슐|nendo|chibi/.test(n)) return { category: 'sd', subtype: raw.trim() };
  if (/피그마|액션|가동|figma|action/.test(n)) return { category: 'action', subtype: raw.trim() };
  // '프라이즈'가 프라모델의 '프라'에 먼저 걸리지 않게 앞에 둔다
  if (/경품|프라이즈|prize/.test(n)) return { category: 'prize', subtype: norm(raw) === '경품피규어' ? '' : raw.trim() };
  if (/프라|모델|kit|model/.test(n)) return { category: 'kit', subtype: raw.trim() };
  if (/아크릴|뱃지|배지|키링|포스터|브로마이드|카드|굿즈|인형|누이|스티커|블루레이|앨범|goods|^(책|옷)$/.test(n)) return { category: 'goods', subtype: raw.trim() };
  return { category: 'etc', subtype: n === '기타' ? '' : raw.trim() };
}

function parseBool(raw: string): boolean | null | undefined {
  const n = norm(raw);
  if (!n) return null;
  if (/^(있음|유|o|y|yes|true|1|보유)$/.test(n)) return true;
  if (/^(없음|무|x|n|no|false|0|분실)$/.test(n)) return false;
  return undefined;
}

export interface ImportRow {
  line: number;
  data: Record<string, unknown> & { name: string };
  errors: string[];
  warnings: string[];
  /** 외부 사진 주소. 없거나 http 주소가 아니면 빈 문자열 */
  photoUrl: string;
}

/** 원본 행들을 매핑대로 해석한다. 못 읽은 값은 비우고 경고로 알리며, 저장할 수 없는 행만 오류로 둔다. */
export function interpretRows(rows: Record<string, unknown>[], mapping: Mapping): ImportRow[] {
  const photo = photoColumn([...new Set(rows.flatMap((r) => Object.keys(r)))]);
  return rows.map((row, i) => {
    const data: Record<string, unknown> = {};
    const url = photo && typeof row[photo] === 'string' ? unguard(row[photo]).trim() : '';
    const photoUrl = /^https?:\/\/\S+$/i.test(url) && url.length <= 4000 ? url : '';
    const warnings: string[] = [];
    for (const [col, key] of Object.entries(mapping)) {
      if (!key) continue;
      const def = FIELD.get(key)!;
      const v = row[col];
      const raw = v == null ? '' : unguard(String(v)).trim();
      const bad = () => warnings.push(`${def.label} "${raw.slice(0, 20)}" 해석 불가, 비워 둡니다`);
      switch (def.type) {
        case 'text':
          if (raw || data[key] === undefined) data[key] = raw;
          break;
        case 'money': {
          const m = parseMoney(raw);
          if (m === undefined || (m !== null && m < 0)) bad();
          data[key] = m === undefined || (m ?? 0) < 0 ? null : m;
          break;
        }
        case 'cm': {
          const n = Number(raw.replace(/cm$/i, '').replace(',', '.').trim());
          if (raw && !(n > 0 && n <= 500)) bad();
          data[key] = raw && n > 0 && n <= 500 ? n : null;
          break;
        }
        case 'date': {
          const d = parseDate(raw);
          if (!d) bad();
          else if (d.partial) warnings.push(`${def.label} "${raw}" → ${d.value}`);
          data[key] = d?.value ?? null;
          break;
        }
        case 'status': {
          const s = parseStatus(raw);
          if (!s) warnings.push(`상태 "${raw}" → 보유`);
          data[key] = s ?? 'owned';
          break;
        }
        case 'category': {
          const c = parseCategory(raw);
          data.category = c.category;
          if (c.subtype && !data.subtype) data.subtype = c.subtype;
          break;
        }
        case 'bool': {
          const b = parseBool(raw);
          if (b === undefined) bad();
          data[key] = b ?? null;
          break;
        }
        case 'count': {
          // 비어 있으면 넣지 않는다. 저장할 때 1개가 된다
          const n = Number(raw.replace(/[,\s]|개$/g, ''));
          const ok = Number.isInteger(n) && n >= 1 && n <= 9999;
          if (raw && !ok) warnings.push(`${def.label} "${raw.slice(0, 20)}" 해석 불가, 1개로 둡니다`);
          if (raw && ok) data[key] = n;
          break;
        }
        case 'rating': {
          const n = Math.round(Number(raw));
          if (raw && !(n >= 1 && n <= 5)) bad();
          data[key] = raw && n >= 1 && n <= 5 ? n : null;
          break;
        }
      }
    }
    // '기타'처럼 종류만으로는 알 수 없는 것도 대분류가 굿즈라고 하면 굿즈다
    if (data.category === 'etc' && typeof row.대분류 === 'string' && /굿즈|서적|인형/.test(row.대분류)) {
      data.category = 'goods';
      data.subtype ||= '기타';
    }
    if (Array.isArray(row.payments)) data.payments = row.payments.map((p) => ({ kind: p?.kind, amount: p?.amount, dueDate: p?.dueDate ?? null, paidDate: p?.paidDate ?? null }));
    if (typeof row.art === 'string' && row.art) data.art = row.art;
    if (!data.name) data.name = data.character || '';
    if (typeof data.refUrl === 'string' && data.refUrl && !/^https?:\/\//i.test(data.refUrl)) {
      warnings.push('참고 링크가 http로 시작하지 않아 비워 둡니다');
      data.refUrl = '';
    }
    const errors: string[] = [];
    if (!data.name) errors.push('제품명과 캐릭터가 모두 비어 있습니다');
    else {
      const r = figureCreate.safeParse(data);
      if (!r.success) errors.push(`${FIELD.get(r.error.issues[0]?.path[0] as keyof Figure)?.label ?? ''} ${firstIssue(r.error)}`.trim());
    }
    return { line: i + 1, data: data as ImportRow['data'], errors, warnings, photoUrl };
  });
}

export function parseCsv(text: string): { headers: string[]; rows: Record<string, unknown>[] } {
  const r = Papa.parse<Record<string, unknown>>(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  const headers = (r.meta.fields ?? []).filter(Boolean);
  return { headers, rows: r.data };
}

/** v2 백업, 기존 Figure-DB JSON, 단순 배열을 모두 받는다 */
export function parseJson(text: string): { headers: string[]; rows: Record<string, unknown>[] } {
  const j = JSON.parse(text.replace(/^\uFEFF/, '')) as unknown;
  const list = Array.isArray(j) ? j : j && typeof j === 'object' ? ((j as Record<string, unknown>).figures ?? (j as Record<string, unknown>).items) : null;
  if (!Array.isArray(list)) throw new Error('피규어 목록을 찾지 못했습니다. 배열이거나 figures 항목이 있어야 합니다.');
  const rows = list.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((h) => rows.some((r) => typeof r[h] !== 'object' || r[h] === null));
  return { headers, rows };
}

/** 한국어 엑셀이 저장한 CP949 CSV도 읽는다 */
export function decodeText(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('euc-kr').decode(buf);
  }
}

// ───────────── 내보내기

/** 엑셀이 수식으로 실행하지 않도록 막는다 */
const guard = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

function cell(f: Figure, d: FieldDef): string | number {
  const v = f[d.key];
  if (v == null) return '';
  if (d.type === 'status') return STATUS_LABEL[v as Status];
  if (d.type === 'category') return CATEGORY_LABEL[v as Category];
  if (d.type === 'bool') return v ? '있음' : '없음';
  return typeof v === 'number' ? v : guard(String(v));
}

const csv = (fields: string[], data: (string | number)[][]) => '\uFEFF' + Papa.unparse({ fields, data }, { newline: '\r\n' });

export const toCsv = (list: Figure[]) => csv(FIELDS.map((f) => f.label), list.map((f) => FIELDS.map((d) => cell(f, d))));

const LEGACY_TYPE: Record<Category, string> = { scale: '스케일피규어', sd: '넨도로이드', action: '기타', kit: '기타', prize: '경품피규어', goods: '기타', etc: '기타' };
/** 위시는 기존 Figure-DB에 없는 상태다. 다른 상태로 바꾸면 뜻이 달라지므로 그대로 적는다 */
const LEGACY_STATUS: Record<Status, string> = { owned: '보유', preorder: '예약', wish: '위시', sold: '판매' };
/** 기존 Figure-DB가 종류로 정하는 대분류. 상위 폴더 backend의 infer_major_category와 같은 규칙이다 */
const LEGACY_MAJOR: Record<string, string> = {
  ...Object.fromEntries(['아크릴', '캔뱃지', '키링', '브로마이드+포스터', '카드지갑'].map((t) => [t, '소형·지류 굿즈'])),
  ...Object.fromEntries(['책', '블루레이', '음악 앨범'].map((t) => [t, '서적·미디어'])),
  ...Object.fromEntries(['누이', '옷'].map((t) => [t, '인형·의류·기타'])),
};
/** 그쪽에 없는 종류의 굿즈는 '기타'가 든 대분류로 보낸다 */
const legacyMajor = (f: Figure) => LEGACY_MAJOR[f.subtype] ?? (f.category === 'goods' ? '인형·의류·기타' : '피규어');
/** 구매연도 선택지는 2022부터고, 그 앞은 '2021이전' 하나다 */
const legacyYear = (date: string | null) => (!date ? '' : date < '2022' ? '2021이전' : date.slice(0, 4));

export function toLegacyCsv(list: Figure[]): string {
  return csv(
    LEGACY_HEADERS,
    list.map((f) => [
      guard(f.character || f.name),
      legacyMajor(f),
      guard(f.subtype || LEGACY_TYPE[f.category]),
      guard(f.genre),
      guard(f.series),
      LEGACY_STATUS[f.status],
      guard(f.selection),
      legacyYear(f.purchaseDate),
      f.price ?? '',
      guard(f.location),
      guard(f.name),
      guard(f.refUrl),
      '',
    ]),
  );
}

export function toJson(list: FigureView[], exportedAt: string): string {
  const figures = list.map(({ placement: _p, box: _b, image: _i, imageW: _w, imageH: _h, ...f }) => ({ ...f, payments: f.payments.map(({ figureId: _f, ...p }) => p) }));
  return JSON.stringify({ format: 'figure-db', version: 2, exportedAt, figures }, null, 2);
}

const md = (s: string) => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function toMarkdown(list: Figure[], title: string): string {
  const out = [`# ${title}`, ''];
  for (const s of STATUSES) {
    const items = list.filter((f) => f.status === s);
    if (!items.length) continue;
    out.push(`## ${STATUS_LABEL[s]} (${items.length})`, '', '| 캐릭터 | 제품명 | 작품 | 제조사 | 스케일 | 구매가 |', '| --- | --- | --- | --- | --- | ---: |');
    for (const f of items) out.push(`| ${[f.character, f.name, f.series, f.manufacturer, f.scale].map(md).join(' | ')} | ${f.price == null ? '' : f.price.toLocaleString('ko-KR')} |`);
    out.push('');
  }
  return out.join('\n');
}
