'use client';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { FigureView } from '@/lib/domain';

/** 새 피규어를 열 때 미리 채울 값. boxId가 있으면 저장하면서 그 박스에 연결한다. */
export interface NewPreset {
  values?: Partial<FigureView>;
  boxId?: string;
  /** 제품 사진(data URL). 고를 수 있게 보여 주기만 하고 저절로 쓰지 않는다 */
  photo?: string | null;
  onCreated?: (f: FigureView) => void;
}
type SheetState = { mode: 'edit'; id: string } | { mode: 'new'; preset: NewPreset; key: number } | null;

const Ctx = createContext<{
  sheet: SheetState;
  openFigure: (id: string) => void;
  openNew: (p?: NewPreset) => void;
  closeSheet: () => void;
  palette: boolean;
  setPalette: (v: boolean) => void;
} | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const [sheet, setSheet] = useState<SheetState>(null);
  const [palette, setPalette] = useState(false);
  const value = useMemo(
    () => ({ sheet, palette, setPalette, openFigure: (id: string) => setSheet({ mode: 'edit', id }), openNew: (preset: NewPreset = {}) => setSheet({ mode: 'new', preset, key: Date.now() }), closeSheet: () => setSheet(null) }),
    [sheet, palette],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useUi() {
  const v = useContext(Ctx);
  if (!v) throw new Error('UiProvider 밖에서 사용했습니다');
  return v;
}
