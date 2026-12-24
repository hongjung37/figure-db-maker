'use client';
import { useCallback, useReducer } from 'react';

interface H<T> {
  past: T[];
  now: T;
  future: T[];
}
export type HistoryAction<T> = { type: 'set'; value: T; map?: (v: T) => T } | { type: 'replace'; value: T } | { type: 'reset'; value: T } | { type: 'sync'; from: T; value: T; map: (v: T) => T } | { type: 'undo' } | { type: 'redo' };

const LIMIT = 200;
export function historyReducer<T>(h: H<T>, a: HistoryAction<T>): H<T> {
  switch (a.type) {
    case 'set':
      return a.value === h.now ? h : { past: [...(a.map ? h.past.map(a.map) : h.past), a.map ? a.map(h.now) : h.now].slice(-LIMIT), now: a.value, future: [] };
    case 'replace':
      return { ...h, now: a.value };
    case 'reset':
      return { past: [], now: a.value, future: [] };
    case 'sync':
      return { past: h.past.map(a.map), now: h.now === a.from ? a.value : a.map(h.now), future: h.future.map(a.map) };
    case 'undo':
      return h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h;
    case 'redo':
      return h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h;
  }
}

/** set은 되돌릴 수 있는 변경, replace는 기록을 남기지 않는 보정(서버 응답 반영 등) */
export function useHistory<T>(initial: T) {
  const [h, dispatch] = useReducer(historyReducer<T>, { past: [], now: initial, future: [] });
  return {
    value: h.now,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
    /** map을 주면 지난 기록을 함께 고친다 */
    set: useCallback((value: T, map?: (v: T) => T) => dispatch({ type: 'set', value, map }), []),
    replace: useCallback((value: T) => dispatch({ type: 'replace', value }), []),
    reset: useCallback((value: T) => dispatch({ type: 'reset', value }), []),
    /** 밖에서 일어난 변경. 기록 전체에 반영해, 되돌리기가 그것까지 취소하지 않게 한다 */
    sync: useCallback((c: { from: T; value: T; map: (v: T) => T }) => dispatch({ type: 'sync', ...c }), []),
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
  };
}

export const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
export const dialogOpen = () => !!document.querySelector('dialog[open]');
