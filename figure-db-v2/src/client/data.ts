'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { assignCovers } from '@/lib/cover';
import { displayName, isGoods, type Cabinet, type FigureView, type Scene, type SceneSummary } from '@/lib/domain';
import type { PhotosAnswer, UnshotAnswer } from '@/lib/photos';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/validate';
import { api, errorText } from './api';
import { flushSaves, savesSettled } from './autosave';
import { toast } from './toast';

/** 진행 중인 자동 저장이 끝난 뒤에 읽는다. 저장하기 전의 값이 화면에 되돌아오지 않게 한다. */
const read = <T>(url: string) => async () => {
  await savesSettled();
  return api<T>(url);
};
/** 여러 화면이 함께 쓰는 목록. 보고 있는 화면이 없을 때도 다시 읽을 수 있도록 AppShell이 등록한다. */
export const SHARED = {
  figures: read<FigureView[]>('/api/figures'),
  cabinets: read<Cabinet[]>('/api/cabinets'),
  scenes: read<SceneSummary[]>('/api/scenes'),
  settings: read<Settings>('/api/settings'),
};
export const useFigures = () => useQuery({ queryKey: ['figures'], queryFn: SHARED.figures }).data ?? [];
/** 작품마다 정해진 재킷 색 */
export function useTones(): (series: string) => number {
  const figures = useFigures();
  const map = useMemo(() => assignCovers(figures.filter((f) => !isGoods(f)).map((f) => f.series), figures.map((f) => f.series)), [figures]);
  return (s) => map.get(s) ?? 0;
}
export const useCabinets = () => useQuery({ queryKey: ['cabinets'], queryFn: SHARED.cabinets }).data ?? [];
/** 배치 화면은 받은 목록에서 시작해 통째로 저장한다. 바뀐 줄 알면서 아직 다시 읽지 못한 목록이면 ready가 아니다. */
export function useFreshCabinets() {
  const qc = useQueryClient();
  const [old] = useState(() => !!qc.getQueryState(['cabinets'])?.isInvalidated);
  const q = useQuery({ queryKey: ['cabinets'], queryFn: SHARED.cabinets });
  return { cabinets: q.data ?? [], ready: !old || q.isFetchedAfterMount || q.isError };
}
export const useScenes = () => useQuery({ queryKey: ['scenes'], queryFn: SHARED.scenes }).data ?? [];
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: SHARED.settings }).data ?? DEFAULT_SETTINGS;
/** 이 피규어로 찍은 사진. 연결하지 않았으면 묻지 않는다. 사진 앱에서 고치고 돌아오면 다시 읽는다 */
export function useFigurePhotos(f: FigureView) {
  const on = !!useSettings().photos && !f.isSample;
  const q = useQuery({ queryKey: ['photos', 'figure', f.id], queryFn: () => api<PhotosAnswer>(`/api/figures/${f.id}/photos`), enabled: on, retry: false });
  return { on, data: on ? q.data : undefined, failed: q.isError };
}
/** 가지고 있는데 한 번도 안 찍은 것. down이면 사진 앱을 읽지 못했다 */
export function useUnshot(): { ids?: Set<string>; down: boolean } {
  const on = !!useSettings().photos;
  const { data, isError } = useQuery({ queryKey: ['photos', 'unshot'], queryFn: () => api<UnshotAnswer>('/api/photos/unshot'), enabled: on, retry: false });
  const ids = useMemo(() => (on && data?.state === 'ok' ? new Set(data.ids) : undefined), [on, data]);
  return { ids, down: !on || isError || (!!data && data.state !== 'ok') };
}
/**
 * 편집기는 받은 값에서 시작해 박스 전체를 저장한다. 전에 본 값을 주면 그 사이 바뀐 연결을 덮어쓰므로,
 * 열 때마다 새로 읽고 그것만 준다.
 */
export function useScene(id: string) {
  const q = useQuery({ queryKey: ['scene', id], queryFn: read<Scene>(`/api/scenes/${id}`), retry: false, refetchOnMount: 'always' });
  return { data: q.isFetchedAfterMount && q.isSuccess ? q.data : undefined, error: q.error };
}

/**
 * 연결 관계가 서로 얽혀 있어 바뀌면 전부 다시 읽는다. 로컬 DB라 부담이 없다.
 * 지금 화면에 없는 목록도 읽어 둔다. 옛 배치를 들고 있다가 배치 화면을 열면 그것으로 덮어쓰게 된다.
 */
export function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all([
    ...['figures', 'cabinets', 'scenes'].map((k) => qc.invalidateQueries({ queryKey: [k], refetchType: 'all' })),
    ...['scene', 'shares'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
  ]);
}

export function usePatchFigure() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<FigureView> }) => api<FigureView>(`/api/figures/${id}`, { method: 'PATCH', json: patch }),
    // 화면을 먼저 바꾸고, 실패하면 되돌린다
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: ['figures'] });
      const prev = qc.getQueryData<FigureView[]>(['figures']);
      qc.setQueryData<FigureView[]>(['figures'], (l) => l?.map((f) => (f.id === id ? { ...f, ...patch } : f)));
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['figures'], ctx.prev);
      toast(errorText(e), { tone: 'error' });
    },
    onSuccess: (f) => qc.setQueryData<FigureView[]>(['figures'], (l) => l?.map((x) => (x.id === f.id ? f : x))),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['figures'] });
      void qc.invalidateQueries({ queryKey: ['cabinets'] });
    },
  });
}

export function useDeleteFigures() {
  const refresh = useRefresh();
  return async (ids: string[]) => {
    try {
      const { removed } = await api<{ removed: FigureView[] }>('/api/figures/bulk', { method: 'POST', json: { ids, delete: true } });
      await refresh();
      toast(removed.length === 1 ? `${displayName(removed[0])} 삭제됨` : `${removed.length}개 삭제됨`, {
        action: {
          label: '되돌리기',
          run: async () => {
            try {
              await flushSaves();
              await api('/api/figures/restore', { method: 'POST', json: removed });
              await refresh();
              toast('되돌렸습니다');
            } catch (e) {
              toast(errorText(e), { tone: 'error' });
            }
          },
        },
      });
      return true;
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
      return false;
    }
  };
}

/** 의도한 중복 표시. 바꿀 때마다 지금 목록에서 더하고 빼서, 하나를 되돌려도 다른 표시가 사라지지 않는다. */
export function useIgnoredPairs() {
  const qc = useQueryClient();
  const save = useSaveSettings();
  const now = async () => (await qc.ensureQueryData({ queryKey: ['settings'], queryFn: SHARED.settings })).ignoredPairs;
  return {
    /** 새로 더한 쌍만 돌려준다 */
    add: async (pairs: string[]) => {
      const had = await now();
      const fresh = pairs.filter((p) => !had.includes(p));
      await save({ ignoredPairs: [...had, ...fresh] });
      return fresh;
    },
    remove: async (pairs: string[]) => save({ ignoredPairs: (await now()).filter((p) => !pairs.includes(p)) }),
  };
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return async (patch: Partial<Settings>) => {
    const next = await api<Settings>('/api/settings', { method: 'PUT', json: patch });
    qc.setQueryData(['settings'], next);
  };
}
