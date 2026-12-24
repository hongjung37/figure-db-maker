'use client';
import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
  action?: { label: string; run: () => void };
  /** 같은 key의 알림은 새것으로 갈아 끼운다. 지난 알림의 되돌리기가 엉뚱한 것을 되돌리지 않게 한다. */
  key?: string;
}
let list: Toast[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function dismiss(id: number) {
  list = list.filter((t) => t.id !== id);
  emit();
}
/** key가 같은 알림을 치운다. 그 되돌리기가 더는 맞지 않을 때 쓴다 */
export function dismissKey(key: string) {
  if (!list.some((t) => t.key === key)) return;
  list = list.filter((t) => t.key !== key);
  emit();
}
export function toast(text: string, opt: { tone?: Toast['tone']; action?: Toast['action']; key?: string } = {}) {
  const t: Toast = { id: ++seq, text, tone: opt.tone ?? 'info', action: opt.action, key: opt.key };
  list = [...list.filter((x) => !t.key || x.key !== t.key).slice(-2), t];
  emit();
  setTimeout(() => dismiss(t.id), opt.action ? 8000 : opt.tone === 'error' ? 6500 : 3000);
}
const EMPTY: Toast[] = [];
export const useToasts = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => list,
    () => EMPTY,
  );
