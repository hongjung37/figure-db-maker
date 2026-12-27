import type { Figure } from '@/lib/domain';
import type { ProviderSlot } from '@/lib/validate';
import { localMatting } from './local/matting';
import { notionDryRun } from './local/notion';
import { localSearch } from './local/search';
import { localVision } from './local/vision';
import { legacyDino } from './remote/legacy-dino';
import { legacyGemini, legacyLens } from './remote/legacy-identify';
import { legacyMatting } from './remote/legacy-matting';
import { sajinjang } from './remote/sajinjang';
import type { IdentifyProvider, MattingProvider, PhotoProvider, ProductSearchProvider, ProviderStatus, SyncProvider, VisionProvider } from './types';

/** 데이터 > 연동에서 고를 수 있는 것들. 첫 번째가 기본값이고, 다른 것이 실패하면 돌아오는 곳이다. */
export const visionProviders: [VisionProvider, ...VisionProvider[]] = [localVision, legacyDino];
export const mattingProviders: [MattingProvider, ...MattingProvider[]] = [localMatting, legacyMatting];
/** 사진이 밖으로 나가는 자리라 기본값이 없다. 고르기 전에는 쓰지 않는다. */
export const identifyProviders: IdentifyProvider[] = [legacyGemini, legacyLens];
/** 따로 설치하는 앱이라 기본값이 없다 */
export const photoProviders: PhotoProvider[] = [sajinjang];

export const pickVision = (id: string): VisionProvider => visionProviders.find((p) => p.id === id) ?? visionProviders[0];
export const pickMatting = (id: string): MattingProvider => mattingProviders.find((p) => p.id === id) ?? mattingProviders[0];
export const pickIdentify = (id: string): IdentifyProvider | null => identifyProviders.find((p) => p.id === id) ?? null;
export const pickPhotos = (id: string): PhotoProvider | null => photoProviders.find((p) => p.id === id) ?? null;

/** 설정에 이름이 저장되는 자리. 키는 설정 항목의 이름과 같다. */
export const choices: Record<ProviderSlot, { id: string; name: string; about: string; check?(): Promise<ProviderStatus> }[]> = { vision: visionProviders, matting: mattingProviders, identify: identifyProviders, photos: photoProviders };

/**
 * 실제 서비스를 붙일 때 바꾸는 유일한 파일.
 * docs/PROVIDERS.md에 단계별 안내가 있다.
 */
export const providers: {
  search: ProductSearchProvider;
  sync: SyncProvider<Figure>;
} = {
  search: localSearch,
  sync: notionDryRun,
};
