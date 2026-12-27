import { z } from 'zod';
import { CATEGORIES, FINISHES, PAYMENT_KINDS, STATUSES, type Figure } from './domain';
import { FIELDS } from './io';
import { artKey, DEFAULT_SETTINGS, isRealDate, settingsInput, shareInput } from './validate';

/**
 * 전체 백업(zip) 안의 backup.json 형식.
 * 표에 열을 더하면 여기에도 더하고, 예전 백업에는 없는 열이므로 .default()를 붙인다.
 * 예전 프로그램이 읽을 수 없을 만큼 바뀌면 BACKUP_VERSION을 올린다.
 */
export const BACKUP_VERSION = 1;
export const BACKUP_JSON = 'backup.json';
/** media 폴더 안의 경로. 이 모양이 아니면 zip에서 꺼내지도, 파일로 쓰지도 않는다. */
export const MEDIA_NAME = /^(scenes|crops|figures)\/[A-Za-z0-9_-]{1,64}(\.cut)?\.(webp|jpg|png)$/;

/** 사람이 읽을 이유가 담긴 오류. 화면에 그대로 보여 준다. */
export class BackupError extends Error {}

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const text = z.string().max(20_000);
const date = z.string().refine(isRealDate).nullable();
const int = z.number().int();
const size = z.number().positive();
const media = z.string().regex(MEDIA_NAME);

/** DB의 한 줄 그대로. 모르는 열이 있으면 조용히 버리지 않고 거절한다. */
export const rows = {
  figures: z.strictObject({
    id,
    name: text.min(1),
    character: text,
    series: text,
    manufacturer: text,
    category: z.enum(CATEGORIES),
    subtype: text,
    scale: text,
    genre: text,
    status: z.enum(STATUSES),
    height: size.nullable(),
    width: size.nullable(),
    depth: size.nullable(),
    shop: text,
    purchaseDate: date,
    releaseDate: date,
    quantity: int.min(1).default(1),
    price: int.nullable(),
    estimate: int.nullable(),
    soldPrice: int.nullable(),
    soldDate: date,
    hasBox: z.boolean().nullable(),
    rating: int.min(1).max(5).nullable(),
    note: text,
    refUrl: text.refine((v) => v === '' || /^https?:\/\//i.test(v)),
    location: text,
    selection: text,
    art: artKey.nullable(),
    image: media.nullable(),
    imageW: int.nullable(),
    imageH: int.nullable(),
    isSample: z.boolean(),
    createdAt: text,
    updatedAt: text,
  }),
  payments: z.strictObject({ id, figureId: id, kind: z.enum(PAYMENT_KINDS), amount: int, dueDate: date, paidDate: date }),
  cabinets: z.strictObject({ id, name: text.min(1), width: size, depth: size, finish: z.enum(FINISHES), sort: int, isSample: z.boolean() }),
  tiers: z.strictObject({ id, cabinetId: id, sort: int, height: size, cells: int.min(1).max(50) }),
  placements: z.strictObject({ figureId: id, tierId: id, x: z.number(), z: z.number() }),
  scenes: z.strictObject({ id, title: text, image: media, width: int.positive(), height: int.positive(), isSample: z.boolean(), createdAt: text }),
  boxes: z.strictObject({ id, sceneId: id, x: z.number(), y: z.number(), w: size, h: size, label: text, source: z.enum(['auto', 'manual']), confidence: z.number().nullable(), figureId: id.nullable(), crop: media.nullable() }),
  shares: z.strictObject({ id, title: text, config: text.refine((v) => { try { return shareInput.safeParse(JSON.parse(v)).success; } catch { return false; } }), createdAt: text }),
};
const tablesSchema = z.strictObject({
  figures: z.array(rows.figures),
  payments: z.array(rows.payments),
  cabinets: z.array(rows.cabinets),
  tiers: z.array(rows.tiers),
  placements: z.array(rows.placements),
  scenes: z.array(rows.scenes),
  boxes: z.array(rows.boxes),
  shares: z.array(rows.shares),
  settings: settingsInput.nullable(),
});
export type Tables = z.infer<typeof tablesSchema>;
export type TableName = keyof typeof rows;

const TABLE_LABEL: Record<TableName | 'settings', string> = { figures: '피규어', payments: '결제 내역', cabinets: '진열장', tiers: '진열장 층', placements: '배치', scenes: '사진', boxes: '사진 박스', shares: '공유 페이지', settings: '설정' };

const docSchema = z.object({
  app: z.literal('figure-db'),
  kind: z.literal('backup'),
  version: int,
  createdAt: z.iso.datetime(),
  files: z.array(z.object({ name: media, size: int.min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
  /** DB는 가리키는데 백업할 때 이미 없던 사진 */
  missing: z.array(media),
  tables: tablesSchema,
});
export type BackupDoc = z.infer<typeof docSchema>;
export type BackupFile = BackupDoc['files'][number];

export function mediaRefs(t: Tables): Set<string> {
  return new Set([...t.scenes.map((s) => s.image), ...t.figures.map((f) => f.image), ...t.boxes.map((b) => b.crop)].filter((v): v is string => !!v));
}

/** 표 이름과 몇 번째 줄인지까지 짚어 준다 */
function where(path: PropertyKey[]): string {
  const [top, table, row, col] = path;
  if (top !== 'tables') return String(top ?? '');
  const label = TABLE_LABEL[table as TableName] ?? String(table);
  return typeof row === 'number' ? `${label} ${row + 1}번째${col === undefined ? '' : `, ${String(col)}`}` : label;
}

/** 표끼리 가리키는 것이 모두 있는지, 한 번만 나와야 하는 것이 한 번만 나오는지 */
export function checkTables(t: Tables): void {
  const bad = (table: TableName, i: number, why: string): never => {
    throw new BackupError(`백업 내용이 서로 맞지 않습니다 (${TABLE_LABEL[table]} ${i + 1}번째: ${why})`);
  };
  const unique = (table: TableName, keys: (string | null)[], why: string) => {
    const seen = new Set<string>();
    keys.forEach((k, i) => {
      if (k === null) return;
      if (seen.has(k)) bad(table, i, why);
      seen.add(k);
    });
    return seen;
  };
  const refer = (table: TableName, keys: (string | null)[], to: Set<string>, why: string) => keys.forEach((k, i) => k !== null && !to.has(k) && bad(table, i, why));
  const same = '같은 id가 두 번 나옵니다';
  const figures = unique('figures', t.figures.map((r) => r.id), same);
  const cabinets = unique('cabinets', t.cabinets.map((r) => r.id), same);
  const tiers = unique('tiers', t.tiers.map((r) => r.id), same);
  const scenes = unique('scenes', t.scenes.map((r) => r.id), same);
  for (const k of ['payments', 'boxes', 'shares'] as const) unique(k, t[k].map((r) => r.id), same);
  unique('placements', t.placements.map((r) => r.figureId), '한 피규어가 두 곳에 놓여 있습니다');
  unique('boxes', t.boxes.map((r) => r.figureId), '한 피규어가 박스 두 개에 연결되어 있습니다');
  refer('payments', t.payments.map((r) => r.figureId), figures, '없는 피규어를 가리킵니다');
  refer('tiers', t.tiers.map((r) => r.cabinetId), cabinets, '없는 진열장을 가리킵니다');
  refer('placements', t.placements.map((r) => r.figureId), figures, '없는 피규어를 가리킵니다');
  refer('placements', t.placements.map((r) => r.tierId), tiers, '없는 층을 가리킵니다');
  refer('boxes', t.boxes.map((r) => r.sceneId), scenes, '없는 사진을 가리킵니다');
  refer('boxes', t.boxes.map((r) => r.figureId), figures, '없는 피규어를 가리킵니다');
}

export function parseBackup(json: string): BackupDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError('백업 내용이 깨져 있습니다');
  }
  const head = raw as { app?: unknown; kind?: unknown; version?: unknown } | null;
  if (head?.app !== 'figure-db' || head.kind !== 'backup') throw new BackupError('Figure-DB의 전체 백업 파일이 아닙니다');
  // 형식을 따지기 전에 버전부터 본다. 새 형식을 '깨졌다'고 말하면 안 된다.
  if (typeof head.version === 'number' && head.version > BACKUP_VERSION) throw new BackupError('더 새로운 버전의 Figure-DB에서 만든 백업입니다. 프로그램을 새로 받은 뒤 복원해 주세요');
  const r = docSchema.safeParse(raw);
  if (!r.success) throw new BackupError(`백업 내용이 깨져 있습니다 (${where(r.error.issues[0].path)})`);
  const doc = r.data;
  checkTables(doc.tables);
  const listed = new Set([...doc.files.map((f) => f.name), ...doc.missing]);
  if (listed.size !== doc.files.length + doc.missing.length) throw new BackupError('백업 내용이 서로 맞지 않습니다 (사진 목록이 겹칩니다)');
  for (const name of mediaRefs(doc.tables)) if (!listed.has(name)) throw new BackupError(`백업 내용이 서로 맞지 않습니다 (사진 목록에 ${name} 파일이 없습니다)`);
  return doc;
}

const KEYS: Record<TableName, 'id' | 'figureId'> = { figures: 'id', payments: 'id', cabinets: 'id', tiers: 'id', placements: 'figureId', scenes: 'id', boxes: 'id', shares: 'id' };
const byKey = (r: object) => JSON.stringify(Object.fromEntries(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1))));

/** 줄 순서와 열 순서가 달라도 내용이 같으면 같은 글자가 나온다. 지문과 비교에 쓴다. */
export function canonical(t: Tables): string {
  const out = (Object.keys(KEYS) as TableName[]).map((k) => {
    const list = t[k] as unknown as Record<string, unknown>[];
    return `${k}[${[...list].sort((a, b) => (String(a[KEYS[k]]) < String(b[KEYS[k]]) ? -1 : 1)).map(byKey).join()}]`;
  });
  return [...out, `settings${t.settings ? byKey(t.settings) : ''}`].join('\n');
}

/** 이름이 바뀐 사진을 표에도 반영한다 */
export function renameMedia(t: Tables, names: Map<string, string>): Tables {
  if (!names.size) return t;
  const to = <T extends string | null>(v: T): T => ((v && names.get(v)) ?? v) as T;
  return {
    ...t,
    figures: t.figures.map((f) => ({ ...f, image: to(f.image) })),
    scenes: t.scenes.map((s) => ({ ...s, image: to(s.image) })),
    boxes: t.boxes.map((b) => ({ ...b, crop: to(b.crop) })),
  };
}

export interface GroupDiff {
  key: 'figures' | 'cabinets' | 'scenes' | 'shares';
  before: number;
  after: number;
  removed: string[];
  added: string[];
  changed: { name: string; what: string[] }[];
}
export interface BackupDiff {
  groups: GroupDiff[];
  settings: string[];
  same: boolean;
}

interface Item {
  id: string;
  name: string;
  /** 바뀐 것을 부르는 이름 → 내용 */
  parts: Record<string, unknown>;
  /** 다른 것이 바뀌지 않았을 때만 알릴 것 */
  quiet: unknown;
}

const LABEL = new Map<string, string>(FIELDS.map((f) => [f.key, f.label.replace('(cm)', '')]));
const group = <T, K>(list: T[], key: (v: T) => K) => {
  const m = new Map<K, T[]>();
  for (const v of list) m.set(key(v), [...(m.get(key(v)) ?? []), v]);
  return m;
};
const sorted = (list: object[] | undefined) => (list ?? []).map(byKey).sort();

function items(t: Tables, replaced: Set<string>): Record<GroupDiff['key'], Item[]> {
  const photo = (name: string | null) => (name && replaced.has(name) ? `${name} (다른 내용)` : name);
  const pays = group(t.payments, (p) => p.figureId);
  const tiers = group(t.tiers, (r) => r.cabinetId);
  const puts = group(t.placements, (p) => p.tierId);
  const boxes = group(t.boxes, (b) => b.sceneId);
  return {
    figures: t.figures.map((f) => {
      const { id, image, imageW, imageH, art, isSample, createdAt, updatedAt, ...rest } = f;
      const parts: Record<string, unknown> = Object.fromEntries(Object.entries(rest satisfies Partial<Figure>).map(([k, v]) => [LABEL.get(k) ?? k, v]));
      return { id, name: f.name, parts: { ...parts, 사진: [photo(image), imageW, imageH, art], '결제 내역': sorted(pays.get(id)?.map(({ id: _id, ...p }) => p)) }, quiet: [isSample, createdAt, updatedAt, sorted(pays.get(id))] };
    }),
    cabinets: t.cabinets.map((c) => {
      const own = [...(tiers.get(c.id) ?? [])].sort((a, b) => a.sort - b.sort);
      return {
        id: c.id,
        name: c.name,
        parts: { 이름: c.name, 크기: [c.width, c.depth], 마감: c.finish, 순서: c.sort, 층: own.map((r) => [r.height, r.cells]), 배치: own.flatMap((r, i) => sorted(puts.get(r.id)?.map(({ figureId, x, z }) => ({ figureId, x, z, i })))) },
        quiet: [c.isSample, own],
      };
    }),
    scenes: t.scenes.map((s) => ({ id: s.id, name: s.title, parts: { 제목: s.title, 사진: [photo(s.image), s.width, s.height], 박스: sorted(boxes.get(s.id)?.map((b) => ({ ...b, crop: photo(b.crop) }))) }, quiet: [s.isSample, s.createdAt] })),
    shares: t.shares.map((s) => ({ id: s.id, name: s.title, parts: { 내용: [s.title, s.config] }, quiet: s.createdAt })),
  };
}

/**
 * 복원하면 무엇이 사라지고, 생기고, 바뀌는지.
 * replaced는 이름은 같은데 내용이 다른 사진 파일(백업 쪽 이름)이다.
 */
export function diffTables(now: Tables, next: Tables, replaced = new Set<string>()): BackupDiff {
  const a = items(now, new Set());
  const b = items(next, replaced);
  const eq = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  const groups = (['figures', 'cabinets', 'scenes', 'shares'] as const).map((key): GroupDiff => {
    const old = new Map(a[key].map((i) => [i.id, i]));
    const fresh = new Map(b[key].map((i) => [i.id, i]));
    const changed: GroupDiff['changed'] = [];
    for (const n of b[key]) {
      const o = old.get(n.id);
      if (!o) continue;
      const what = Object.keys(n.parts).filter((k) => !eq(o.parts[k], n.parts[k]));
      if (!what.length && !eq(o.quiet, n.quiet)) what.push('기록 정보');
      if (what.length) changed.push({ name: o.name, what });
    }
    return { key, before: old.size, after: fresh.size, removed: a[key].filter((i) => !fresh.has(i.id)).map((i) => i.name), added: b[key].filter((i) => !old.has(i.id)).map((i) => i.name), changed };
  });
  const s = (t: Tables) => ({ ...DEFAULT_SETTINGS, ...t.settings });
  const [sa, sb] = [s(now), s(next)];
  const settings = ([['owner', '이름'], ['ignoredPairs', '의도한 중복 표시'], ['vision', '피규어 탐지기'], ['matting', '배경 지우기'], ['identify', '사진으로 제품 찾기'], ['photos', '내가 찍은 사진']] as const).filter(([k]) => !eq(sa[k], sb[k])).map(([, l]) => l);
  return { groups, settings, same: !settings.length && groups.every((g) => !g.removed.length && !g.added.length && !g.changed.length) };
}

export interface BackupReview {
  token: string;
  /** 비교한 순간의 상태. 복원할 때 그대로인지 확인한다 */
  fingerprint: string;
  createdAt: string;
  diff: BackupDiff;
  /** 백업에 든 사진 파일 수와, 그중 지금 폴더에 없어서 새로 들어올 수 */
  photos: { total: number; added: number };
  /** 백업할 때 이미 없던 사진 수 */
  missing: number;
}
export interface SavedBackup {
  name: string;
  at: string;
  bytes: number;
}
export interface BackupInfo {
  figures: number;
  cabinets: number;
  scenes: number;
  shares: number;
  photos: number;
  bytes: number;
  missing: number;
  saved: SavedBackup[];
}
