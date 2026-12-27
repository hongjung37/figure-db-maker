import type { Category } from '@/lib/domain';
import type { FigurePhotos } from '@/lib/photos';

/**
 * 외부 서비스가 꽂히는 자리.
 * 기본 구현은 모두 로컬에서 돌고 네트워크를 쓰지 않는다. 실제 연동 방법은 docs/PROVIDERS.md 참고.
 */

export interface VisionStage {
  key: string;
  label: string;
}
export interface VisionBox {
  /** 원본 이미지 픽셀 기준 */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  confidence: number;
  /** 포스터나 책에 인쇄된 그림으로 보인다. 화면은 이런 박스를 빼고, 뺐다고 알린다 */
  printed?: boolean;
}
export type VisionEvent = { type: 'stage'; key: string } | { type: 'done'; boxes: VisionBox[] };
/** start가 true면 v1 서버를 켜거나 다시 켜면 풀리는 문제다. 화면이 켜는 방법을 함께 보여 준다 */
export type ProviderStatus = { ok: true } | { ok: false; reason: string; start?: boolean };

/** 진열장 사진에서 피규어 위치를 찾는다 */
export interface VisionProvider {
  id: string;
  name: string;
  /** 고르는 화면에 보여 줄 한두 문장 */
  about: string;
  stages: VisionStage[];
  /** 지금 쓸 수 있는지. 다른 서버가 필요 없는 탐지기는 두지 않는다 */
  check?(): Promise<ProviderStatus>;
  detect(image: Buffer, size: { width: number; height: number }): AsyncGenerator<VisionEvent>;
}

/** 잘라 낸 사진에서 배경을 지운다. 알파가 있는 WebP를 돌려준다 */
export interface MattingProvider {
  id: string;
  name: string;
  about: string;
  check?(): Promise<ProviderStatus>;
  cutout(image: Buffer): Promise<{ data: Buffer; width: number; height: number }>;
}

export interface ProductHit {
  id: string;
  score: number;
  origin: 'catalog' | 'collection';
  name: string;
  character: string;
  series: string;
  manufacturer: string;
  category: string;
  scale: string;
  genre: string;
  height: number | null;
  width: number | null;
  depth: number | null;
  releaseDate: string | null;
  price: number | null;
  art: string | null;
}

/** 제품 정보를 찾아 입력 칸을 채워 준다 */
export interface ProductSearchProvider {
  id: string;
  name: string;
  search(query: string, limit: number): Promise<ProductHit[]>;
}

export interface SyncResult {
  dryRun: boolean;
  database: unknown;
  pages: unknown[];
}

export interface IdentifyHit {
  name: string;
  character: string;
  series: string;
  category: Category;
  subtype: string;
  scale: string;
  /** 상품 페이지. 없으면 빈 문자열 */
  refUrl: string;
  site: string;
  /** 외부 주소. 화면에 그대로 쓰지 않고 서버가 받아 줄여서 넘긴다 */
  thumbnail: string | null;
}

/**
 * 잘라 낸 사진을 보고 어떤 제품인지 찾는다.
 * 사진이 이 컴퓨터 밖으로 나가므로 기본값은 '쓰지 않음'이고, 사용자가 버튼을 눌렀을 때만 부른다.
 */
export interface IdentifyProvider {
  id: string;
  name: string;
  about: string;
  check?(): Promise<ProviderStatus>;
  identify(image: Buffer, limit: number): Promise<IdentifyHit[]>;
}

/** 사진 앱에서 읽지 못한 이유. 화면에 그대로 보여 준다 */
export class PhotosError extends Error {}

/**
 * 내가 찍은 사진을 가진 다른 앱. 피규어의 id가 서로 같아야 한다.
 * 읽기만 하고, 읽지 못하면 PhotosError를 던진다. 부르는 쪽은 사진 칸만 접는다.
 */
export interface PhotoProvider {
  id: string;
  name: string;
  about: string;
  check(): Promise<ProviderStatus>;
  /** 그 앱에서 이 피규어의 사진을 모두 보는 주소 */
  link(figureId: string): string;
  /** 그 앱이 모르는 피규어면 null */
  figure(figureId: string): Promise<FigurePhotos | null>;
  /** 가지고 있는데 한 번도 안 찍은 피규어의 id */
  unshot(): Promise<string[]>;
  image(shotId: string, size: 'thumb' | 'view'): Promise<{ data: Buffer; type: string }>;
}

/** 컬렉션을 Notion 같은 외부 DB로 내보낸다 */
export interface SyncProvider<T> {
  id: string;
  name: string;
  push(items: T[]): Promise<SyncResult>;
}
