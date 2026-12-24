'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveState = 'saved' | 'saving' | 'error';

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
    chain.current = chain.current.catch(() => {}).then(run);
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
    window.addEventListener('pagehide', now);
    return () => {
      window.removeEventListener('pagehide', now);
      now();
    };
  }, [flush]);

  /** 저장할 필요가 없어졌을 때(통째로 삭제하는 경우) 남은 변경을 저장된 것으로 친다 */
  const discard = useCallback(() => {
    saved.current = latest.current;
  }, []);
  return { state, flush, discard, latest };
}
