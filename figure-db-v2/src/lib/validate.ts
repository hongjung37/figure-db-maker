import { z } from 'zod';
import { CATEGORIES, FINISHES, PAYMENT_KINDS, STATUSES } from './domain';

export const isRealDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** 샘플 그림의 이름. 추가, 삭제 되돌리기, 백업이 같은 규칙을 써야 복원한 피규어도 지웠다가 되돌릴 수 있다 */
export const artKey = z.string().regex(/^[A-Za-z0-9-]{1,40}$/);
const str = (max: number) => z.string().trim().max(max, `${max}자까지 쓸 수 있습니다`);
const date = z.string().refine(isRealDate, '없는 날짜입니다').nullable();
const money = z.number('숫자를 입력하세요').int().min(0, '0원 이상이어야 합니다').max(1_000_000_000, '금액이 너무 큽니다').nullable();
const cm = z.number('숫자를 입력하세요').positive('0보다 커야 합니다').max(500, '500cm 이하로 입력하세요').nullable();

export const figureFields = z.object({
  name: str(200).min(1, '제품명을 입력하세요'),
  character: str(100),
  series: str(100),
  manufacturer: str(100),
  category: z.enum(CATEGORIES),
  subtype: str(60),
  scale: str(30),
  genre: str(60),
  status: z.enum(STATUSES),
  height: cm,
  width: cm,
  depth: cm,
  shop: str(100),
  purchaseDate: date,
  releaseDate: date,
  quantity: z.number('숫자를 입력하세요').int('숫자를 입력하세요').min(1, '1개 이상이어야 합니다').max(9999, '9,999개까지 적을 수 있습니다'),
  price: money,
  estimate: money,
  soldPrice: money,
  soldDate: date,
  hasBox: z.boolean().nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  note: str(5000),
  refUrl: str(2000).refine((v) => v === '' || /^https?:\/\//i.test(v), 'http:// 또는 https://로 시작해야 합니다'),
  location: str(60),
  selection: str(60),
});

export const figurePatch = figureFields.partial();
export const paymentInput = z.object({
  id: id.optional(),
  kind: z.enum(PAYMENT_KINDS),
  amount: z.number('금액을 입력하세요').int().min(0).max(1_000_000_000),
  dueDate: date,
  paidDate: date,
});
export const figureCreate = figurePatch.extend({
  name: figureFields.shape.name,
  art: artKey.nullable().optional(),
  payments: z.array(paymentInput).max(20).optional(),
  boxId: id.optional(),
});
export const figureUpdate = figurePatch.extend({ payments: z.array(paymentInput).max(20).optional() });

export const boxInput = z.object({
  id,
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().positive(),
  h: z.number().positive(),
  label: str(100),
  source: z.enum(['auto', 'manual']),
  confidence: z.number().min(0).max(1).nullable(),
  figureId: id.nullable(),
  /** 지웠다가 되돌린 박스의 썸네일. 이미 있는 박스에서는 서버가 아는 값을 쓴다 */
  crop: z.string().max(200).nullish(),
});

const dim = z.number('숫자를 입력하세요').min(5, '5cm 이상이어야 합니다').max(400, '400cm 이하로 입력하세요');
export const tierInput = z.object({ id, height: dim, cells: z.number().int().min(1).max(8) });
export const cabinetInput = z.object({
  name: str(60).min(1, '이름을 입력하세요'),
  width: dim,
  depth: dim,
  finish: z.enum(FINISHES),
  tiers: z.array(tierInput).min(1, '층이 하나는 있어야 합니다').max(12, '12층까지 만들 수 있습니다'),
});
export const placementInput = z.object({ figureId: id, tierId: id, x: z.number().finite(), z: z.number().finite() });

export const shareInput = z.object({
  title: str(60).min(1, '제목을 입력하세요'),
  owner: str(40),
  message: str(200),
  hidePrices: z.boolean(),
  statuses: z.array(z.enum(STATUSES)).min(1, '상태를 하나 이상 고르세요'),
  showCabinets: z.boolean(),
});
export type ShareConfig = z.infer<typeof shareInput>;

export function firstIssue(e: z.ZodError): string {
  const i = e.issues[0];
  return i ? i.message : '입력을 확인하세요';
}

const bool = z.boolean();
/** 삭제 되돌리기: DELETE가 돌려준 스냅샷을 그대로 받는다 */
export const figureSnapshot = figureFields.extend({
  id,
  art: artKey.nullable(),
  image: z.string().regex(/^(crops|figures)\/[\w-]{1,64}(\.cut)?\.webp$/).nullable(),
  imageW: z.number().int().nullable(),
  imageH: z.number().int().nullable(),
  isSample: bool,
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
  payments: z.array(paymentInput.extend({ id })).max(20),
  placement: z.object({ tierId: id, cabinetId: id, x: z.number(), z: z.number() }).nullable(),
  box: z.object({ id, sceneId: id }).nullable(),
});

const providerId = z.string().regex(/^[a-z0-9-]{0,40}$/);
export const settingsInput = z.object({
  owner: str(40).optional(),
  /** '의도한 중복'으로 표시한 쌍 */
  ignoredPairs: z.array(z.string().max(140)).max(2000).optional(),
  /** 자동 탐지에 쓸 탐지기. 비어 있으면 기본값 */
  vision: providerId.optional(),
  /** 배경 지우기. 비어 있으면 기본값 */
  matting: providerId.optional(),
  /** 사진으로 제품 찾기. 비어 있으면 쓰지 않는다 */
  identify: providerId.optional(),
  /** 내가 찍은 사진을 가져올 앱. 비어 있으면 쓰지 않는다 */
  photos: providerId.optional(),
});
export const PROVIDER_SLOTS = ['vision', 'matting', 'identify', 'photos'] as const;
export type ProviderSlot = (typeof PROVIDER_SLOTS)[number];
export type Settings = Required<z.infer<typeof settingsInput>>;
export const DEFAULT_SETTINGS: Settings = { owner: '', ignoredPairs: [], vision: '', matting: '', identify: '', photos: '' };
