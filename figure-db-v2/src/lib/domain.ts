/** 화면·서버·테스트가 함께 쓰는 도메인 정의 */

export const STATUSES = ['owned', 'preorder', 'wish', 'sold'] as const;
export type Status = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<Status, string> = { owned: '보유', preorder: '예약중', wish: '위시', sold: '판매완료' };

export const CATEGORIES = ['scale', 'sd', 'action', 'kit', 'prize', 'goods', 'etc'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  scale: '스케일 피규어',
  sd: '데포르메',
  action: '액션 피규어',
  kit: '프라모델',
  prize: '경품 피규어',
  goods: '굿즈',
  etc: '기타',
};

/** 키링, 책처럼 진열장 밖에 두는 것. 컬렉션에서 피규어와 다른 탭에 나온다 */
export const isGoods = (f: { category: Category }) => f.category === 'goods';

/** 계속 둘지 정리할지. 노션의 '선택' 값을 그대로 쓰고, 정하지 않았으면 빈 문자열이다 */
export const SELECTIONS = ['필요', '고민', '불필요'];
export const NO_SELECTION = '안 정함';

export const PAYMENT_KINDS = ['full', 'deposit', 'balance', 'shipping'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];
export const PAYMENT_LABEL: Record<PaymentKind, string> = { full: '구매', deposit: '예약금', balance: '잔금', shipping: '배송비' };

export const FINISHES = ['glass', 'white', 'wood', 'black'] as const;
export type Finish = (typeof FINISHES)[number];
export const FINISH_LABEL: Record<Finish, string> = { glass: '유리', white: '화이트', wood: '원목', black: '블랙' };

export const SCALE_PRESETS = ['1/4', '1/6', '1/7', '1/8', '1/12', '1/100', '1/144', '논스케일'];

export interface Payment {
  id: string;
  figureId: string;
  kind: PaymentKind;
  amount: number;
  dueDate: string | null;
  paidDate: string | null;
}

export interface Figure {
  id: string;
  name: string;
  character: string;
  series: string;
  manufacturer: string;
  category: Category;
  subtype: string;
  scale: string;
  genre: string;
  status: Status;
  height: number | null;
  width: number | null;
  depth: number | null;
  shop: string;
  purchaseDate: string | null;
  releaseDate: string | null;
  /** 한 줄로 묶어 적은 개수. price는 이 수량을 모두 합친 값이다. 피규어는 보통 1 */
  quantity: number;
  price: number | null;
  estimate: number | null;
  soldPrice: number | null;
  soldDate: string | null;
  hasBox: boolean | null;
  rating: number | null;
  note: string;
  refUrl: string;
  location: string;
  selection: string;
  art: string | null;
  image: string | null;
  imageW: number | null;
  imageH: number | null;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 연결 정보까지 붙은 피규어. 화면은 항상 이 형태를 받는다. */
export interface FigureView extends Figure {
  payments: Payment[];
  placement: { tierId: string; cabinetId: string; x: number; z: number } | null;
  box: { id: string; sceneId: string } | null;
}

export interface Tier {
  id: string;
  height: number;
  cells: number;
}

export interface Placement {
  figureId: string;
  tierId: string;
  x: number;
  z: number;
}

export interface Cabinet {
  id: string;
  name: string;
  width: number;
  depth: number;
  finish: Finish;
  tiers: Tier[];
  placements: Placement[];
  isSample: boolean;
}

export interface Box {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  source: 'auto' | 'manual';
  confidence: number | null;
  figureId: string | null;
  crop: string | null;
}

export interface SceneSummary {
  id: string;
  title: string;
  image: string;
  width: number;
  height: number;
  isSample: boolean;
  createdAt: string;
  boxCount: number;
  linkedCount: number;
}

export interface Scene extends Omit<SceneSummary, 'boxCount' | 'linkedCount'> {
  boxes: Box[];
}

export const won = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v).toLocaleString('ko-KR')}원`);

/** 1,234,000 → 123.4만 */
export function wonShort(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e8) return `${(v / 1e8).toFixed(1).replace(/\.0$/, '')}억`;
  if (a >= 1e4) return `${(v / 1e4).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '')}만`;
  return v.toLocaleString('ko-KR');
}

export function todayISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** YYYY-MM에 n개월을 더한다 */
export function addMonths(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function dateLabel(iso: string | null): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return `${y}. ${m}. ${d}.`;
}

/** 표시용 이름. 캐릭터명이 있으면 그것을 앞세운다. 굿즈는 한 캐릭터에 키링, 아크릴이 여럿이라 이름을 쓴다. */
export const displayName = (f: Pick<Figure, 'name' | 'character'> & { category?: Category }) => (f.category === 'goods' ? f.name : f.character || f.name);

export function figureImage(f: Pick<Figure, 'image' | 'art' | 'category'>): string {
  if (f.image) return `/api/media/${f.image}`;
  if (f.art) return `/api/art/${f.art}`;
  const blank = f.category === 'action' ? 'kit' : f.category === 'etc' ? 'goods' : f.category;
  return `/api/art/blank-${blank}`;
}

/** 사진을 올린 항목은 배경이 있는 사각 이미지라 선반 위에서 다르게 그린다 */
export const isCutout = (f: Pick<Figure, 'image'>) => !f.image || f.image.endsWith('.cut.webp');

export function uid(): string {
  return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
}

/** 카메라가 붙인 파일 이름(IMG_1234, 20261224_1030, 1)은 제목으로 쓸모가 없어 날짜로 바꾼다 */
export function sceneTitle(fileName: string, now = new Date()): string {
  const base = fileName.replace(/\.[^.]+$/, '').normalize('NFC').trim();
  const camera = !base || /^(img|image|dsc|dscn|dscf|pxl|photo|kakaotalk|screenshot|p|mvimg)?[\s_()\-\d]*$/i.test(base) || /^kakaotalk_/i.test(base);
  return camera ? `진열장 사진 ${now.getMonth() + 1}월 ${now.getDate()}일` : base;
}
