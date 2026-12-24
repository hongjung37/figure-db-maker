'use client';
import { usePathname } from 'next/navigation';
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
/** 옆 패널에 펼친 피규어. list는 앞뒤로 넘길 차례로, 고를 때의 순서를 그대로 쓴다. at은 고른 화면 */
type Picked = { id: string; list: string[]; at: string } | null;

const Ctx = createContext<{
  sheet: SheetState;
  /** 고치는 창 */
  openFigure: (id: string) => void;
  openNew: (p?: NewPreset) => void;
  closeSheet: () => void;
  picked: Picked;
  /** 옆 패널에서 보기 */
  pick: (id: string, list?: string[]) => void;
  unpick: () => void;
  palette: boolean;
  setPalette: (v: boolean) => void;
} | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [last, setPicked] = useState<Picked>(null);
  const [palette, setPalette] = useState(false);
  // 다른 화면으로 가면 패널은 접힌다
  const picked = last?.at === path ? last : null;
  const value = useMemo(
    () => ({
      sheet, palette, setPalette, picked,
      openFigure: (id: string) => setSheet({ mode: 'edit', id }),
      openNew: (preset: NewPreset = {}) => setSheet({ mode: 'new', preset, key: Date.now() }),
      closeSheet: () => setSheet(null),
      pick: (id: string, list: string[] = []) => setPicked({ id, list, at: path }),
      unpick: () => setPicked(null),
    }),
    [sheet, palette, picked, path],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useUi() {
  const v = useContext(Ctx);
  if (!v) throw new Error('UiProvider 밖에서 사용했습니다');
  return v;
}
