'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Cabinet, FigureView, Scene, SceneSummary } from '@/lib/domain';
import { DEFAULT_SETTINGS, type Settings } from '@/lib/validate';
import { api, errorText } from './api';
import { toast } from './toast';

export const useFigures = () => useQuery({ queryKey: ['figures'], queryFn: () => api<FigureView[]>('/api/figures') }).data ?? [];
export const useCabinets = () => useQuery({ queryKey: ['cabinets'], queryFn: () => api<Cabinet[]>('/api/cabinets') }).data ?? [];
export const useScenes = () => useQuery({ queryKey: ['scenes'], queryFn: () => api<SceneSummary[]>('/api/scenes') }).data ?? [];
export const useScene = (id: string) => useQuery({ queryKey: ['scene', id], queryFn: () => api<Scene>(`/api/scenes/${id}`), retry: false });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/api/settings') }).data ?? DEFAULT_SETTINGS;

/** 연결 관계가 서로 얽혀 있어 바뀌면 전부 다시 읽는다. 로컬 DB라 부담이 없다. */
export function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all(['figures', 'cabinets', 'scenes', 'scene', 'shares'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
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
      toast(removed.length === 1 ? `${removed[0].character || removed[0].name} 삭제됨` : `${removed.length}개 삭제됨`, {
        action: {
          label: '되돌리기',
          run: async () => {
            try {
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

export function useSaveSettings() {
  const qc = useQueryClient();
  return async (patch: Partial<Settings>) => {
    const next = await api<Settings>('/api/settings', { method: 'PUT', json: patch });
    qc.setQueryData(['settings'], next);
  };
}
