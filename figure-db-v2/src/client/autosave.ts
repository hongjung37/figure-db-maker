'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'saved' | 'saving' | 'error';

/** 화면에 떠 있는 자동 저장들과, 보냈지만 아직 끝나지 않은 저장들 */
const live = new Set<() => Promise<void>>();
const pending = new Set<Promise<unknown>>();

/** 이 저장이 끝날 때까지 savesSettled가 기다리게 한다 */
export function track<T>(p: Promise<T>): Promise<T> {
  const done = () => void pending.delete(p);
  pending.add(p);
  p.then(done, done);
  return p;
}
/** 보낸 저장이 모두 끝날 때까지 기다린다. 실패도 끝난 것으로 본다. 읽기 전에 부르면 저장하기 전의 값을 받지 않는다. */
export async function savesSettled(): Promise<void> {
  while (pending.size) await Promise.allSettled([...pending]);
}
/** 미뤄 둔 저장까지 지금 보내고 끝나기를 기다린다. 서버 데이터를 되돌린 뒤에 늦은 저장이 덮어쓰지 않게 한다. */
export async function flushSaves(): Promise<void> {
  await Promise.allSettled([...live].map((f) => f()));
  await savesSettled();
}

/**
 * 마지막 변경에서 잠시 뒤 한 번 저장한다. 요청은 한 줄로 세워 순서를 지킨다.
 * 저장하는 사이에 값이 또 바뀌면(되돌려서 예전 값과 같아진 경우도) 끝난 뒤 이어서 다시 저장한다.
 */
export function useAutosave<T>(value: T, save: (v: T) => Promise<void>, opt: { delay: number; onError: (e: unknown) => void }) {
  const [state, setState] = useState<SaveState>('saved');
  const latest = useRef(value);
  const saved = useRef(value);
  const busy = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const fn = useRef({ save, onError: opt.onError });
  latest.current = value;
  fn.current = { save, onError: opt.onError };

  /** 지금 바로 저장한다. 실패하면 던진다 */
  const flush = useCallback((): Promise<void> => {
    const run = async () => {
      try {
        while (latest.current !== saved.current) {
          setState('saving');
          const want = latest.current;
          await fn.current.save(want);
          saved.current = want;
        }
        setState('saved');
      } catch (e) {
        setState('error');
        throw e;
      } finally {
        busy.current--;
      }
    };
    busy.current++;
    chain.current = track(chain.current.catch(() => {}).then(run));
    return chain.current;
  }, []);

  useEffect(() => {
    if (value === saved.current && !busy.current) return setState('saved');
    setState('saving');
    const t = setTimeout(() => flush().catch((e) => fn.current.onError(e)), opt.delay);
    return () => clearTimeout(t);
  }, [value, flush, opt.delay]);

  // 화면을 떠날 때 기다리던 저장을 마저 보낸다
  useEffect(() => {
    const now = () => void flush().catch(() => {});
    live.add(flush);
    window.addEventListener('pagehide', now);
    return () => {
      live.delete(flush);
      window.removeEventListener('pagehide', now);
      // 저장 상태를 보여 주던 화면이 사라졌으니 실패하면 따로 알린다
      flush().catch((e) => fn.current.onError(e));
    };
  }, [flush]);

  /** 저장할 필요가 없어졌을 때(통째로 삭제하는 경우) 남은 변경을 저장된 것으로 친다 */
  const discard = useCallback(() => {
    saved.current = latest.current;
  }, []);
  /**
   * 화면 밖에서 바뀐 것을 받아들인다. change는 저장된 값을 받아 그 변화를 입히는 함수를 돌려준다.
   * 손에 든 값에도 똑같이 입히므로 아직 저장하지 않은 변경은 그대로 저장 대상으로 남는다. 저장하는 중이면 받지 않는다.
   */
  const rebase = useCallback((change: (saved: T) => (v: T) => T) => {
    if (busy.current) return null;
    const from = latest.current;
    const map = change(saved.current);
    const clean = from === saved.current;
    saved.current = map(saved.current);
    latest.current = clean ? saved.current : map(from);
    return { from, value: latest.current, map };
  }, []);
  return { state, flush, discard, rebase, latest };
}
