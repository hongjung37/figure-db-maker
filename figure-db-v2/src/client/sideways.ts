'use client';
import { useEffect, useRef, useState } from 'react';

/** 옆으로 넘기는 칸. 폭과, 앞뒤로 더 있는지를 알려 주고 한 번에 보이는 만큼씩 넘긴다. */
export function useSideways<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const [at, setAt] = useState({ width: 0, before: false, after: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const now = { width: el.clientWidth, before: el.scrollLeft > 8, after: el.scrollLeft + el.clientWidth < el.scrollWidth - 8 };
      setAt((old) => (old.width === now.width && old.before === now.before && old.after === now.after ? old : now));
    };
    // 안의 내용이 넓어져도 다시 잰다
    const ro = new ResizeObserver(read);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener('scroll', read, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', read); };
  }, [key]);
  const turn = (d: 1 | -1) => ref.current?.scrollBy({ left: d * ref.current.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return { ref, ...at, turn };
}
