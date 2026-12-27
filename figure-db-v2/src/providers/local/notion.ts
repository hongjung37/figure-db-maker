import { CATEGORIES, CATEGORY_LABEL, displayName, STATUS_LABEL, STATUSES, type Figure } from '@/lib/domain';
import type { SyncProvider } from '../types';

const select = (names: string[]) => ({ select: { options: [...new Set(names)].filter(Boolean).map((name) => ({ name: name.replace(/,/g, ' ').slice(0, 100) })) } });
const pick = (v: string) => (v ? { select: { name: v.replace(/,/g, ' ').slice(0, 100) } } : undefined);
const num = (v: number | null) => (v == null ? undefined : { number: v });
const day = (v: string | null) => (v ? { date: { start: v } } : undefined);
const rich = (v: string) => (v ? { rich_text: [{ type: 'text', text: { content: v.slice(0, 2000) } }] } : undefined);

/** Notion API가 받는 모양 그대로 만들되 전송하지 않는다. 새 데이터베이스용 열 구성이라 기존 GOODS LIST와는 열과 선택지 이름이 다르다. 그쪽에 맞춘 것은 lib/io.ts의 기존 Figure-DB CSV다. */
export const notionDryRun: SyncProvider<Figure> = {
  id: 'notion-dry-run',
  name: 'Notion 스키마 파일 (전송 없음)',
  async push(items) {
    const col = (f: (x: Figure) => string) => items.map(f);
    return {
      dryRun: true,
      database: {
        title: [{ type: 'text', text: { content: 'Figure-DB' } }],
        properties: {
          유형: { title: {} },
          제품명: { rich_text: {} },
          종류: select(CATEGORIES.map((c) => CATEGORY_LABEL[c])),
          장르: select(col((f) => f.genre)),
          작품: select(col((f) => f.series)),
          제조사: select(col((f) => f.manufacturer)),
          스케일: select(col((f) => f.scale)),
          상태: select(STATUSES.map((s) => STATUS_LABEL[s])),
          구매연도: select(col((f) => f.purchaseDate?.slice(0, 4) ?? '')),
          구매일: { date: {} },
          발매일: { date: {} },
          구매처: select(col((f) => f.shop)),
          수량: { number: { format: 'number' } },
          '산 가격': { number: { format: 'won' } },
          추정가: { number: { format: 'won' } },
          '높이(cm)': { number: { format: 'number' } },
          박스: { checkbox: {} },
          평점: { number: { format: 'number' } },
          메모: { rich_text: {} },
          '참고 링크': { url: {} },
        },
      },
      pages: items.map((f) => ({
        properties: Object.fromEntries(
          Object.entries({
            유형: { title: [{ type: 'text', text: { content: displayName(f).slice(0, 200) } }] },
            제품명: rich(f.name),
            종류: pick(CATEGORY_LABEL[f.category]),
            장르: pick(f.genre),
            작품: pick(f.series),
            제조사: pick(f.manufacturer),
            스케일: pick(f.scale),
            상태: pick(STATUS_LABEL[f.status]),
            구매연도: pick(f.purchaseDate?.slice(0, 4) ?? ''),
            구매일: day(f.purchaseDate),
            발매일: day(f.releaseDate),
            구매처: pick(f.shop),
            수량: num(f.quantity),
            '산 가격': num(f.price),
            추정가: num(f.estimate),
            '높이(cm)': num(f.height),
            박스: f.hasBox == null ? undefined : { checkbox: f.hasBox },
            평점: num(f.rating),
            메모: rich(f.note),
            '참고 링크': f.refUrl ? { url: f.refUrl } : undefined,
          }).filter(([, v]) => v !== undefined),
        ),
      })),
    };
  },
};
