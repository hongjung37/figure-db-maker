'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ChartColumn, Database, Home, LayoutGrid, Moon, Plus, Rows3, ScanSearch, Search, Share2, Sun, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dialogOpen, isTyping } from '@/client/history';
import { SHARED, useFigures, useTones } from '@/client/data';
import { dismiss, useToasts } from '@/client/toast';
import { UiProvider, useUi } from '@/client/ui-state';
import { hasPicture, picturesFirst } from '@/lib/cover';
import { isGoods, type Cabinet, type FigureView, type SceneSummary } from '@/lib/domain';
import { parseQuery } from '@/lib/query';
import type { Settings } from '@/lib/validate';
import { CommandPalette } from './CommandPalette';
import { Cover } from './Cover';
import { FigureSheet } from './FigureSheet';
import { Inspector } from './Inspector';
import { Button, IconButton } from './ui';

export const NAV = [
  { href: '/', label: '홈', icon: Home },
  { href: '/collection', label: '컬렉션', icon: LayoutGrid },
  { href: '/stats', label: '통계', icon: ChartColumn },
  { href: '/scan', label: '사진 스캔', icon: ScanSearch },
  { href: '/planner', label: '배치', icon: Rows3 },
  { href: '/share', label: '공유', icon: Share2 },
  { href: '/transfer', label: '데이터', icon: Database },
];

export function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem('theme', next);
  } catch {
    /* 저장이 막힌 브라우저에서는 이번 방문에만 적용 */
  }
  window.dispatchEvent(new Event('themechange'));
}

export function ThemeButton() {
  return (
    <button type="button" onClick={toggleTheme} aria-label="밝은 화면과 어두운 화면 바꾸기" title="밝은 화면 / 어두운 화면" className="grid size-9 shrink-0 place-items-center rounded-ctl text-ink2 hover:bg-sunk hover:text-ink">
      <Moon size={18} className="dark:hidden" aria-hidden />
      <Sun size={18} className="hidden dark:block" aria-hidden />
    </button>
  );
}

export function Toasts() {
  const list = useToasts();
  const [host, setHost] = useState<HTMLElement | null>(null);
  // 열린 dialog는 최상위 레이어라 토스트를 가린다. popover로 같은 레이어에 올린다.
  useEffect(() => {
    if (!host) return;
    try {
      if (host.matches(':popover-open')) host.hidePopover();
      if (list.length) host.showPopover();
    } catch {
      /* popover를 모르는 브라우저에서는 일반 고정 위치로 보인다 */
    }
  }, [list, host]);
  return (
    <div ref={setHost} popover="manual" role="status" aria-live="polite" className="fixed inset-auto bottom-20 left-1/2 m-0 w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col gap-2 overflow-visible bg-transparent p-0 [&:popover-open]:flex sm:bottom-6">
      {list.map((t) => (
        <div key={t.id} className={clsx('flex items-center gap-3 rounded-ctl py-2 pl-4 pr-2 text-[14px] font-semibold shadow-[0_8px_24px_rgb(var(--shade)/.35)]', t.tone === 'error' ? 'bg-[#b92f2d] text-white' : 'bg-btn text-btnink')} style={{ animation: 'pop-in .18s' }}>
          <span className="py-1">{t.text}</span>
          {t.action && (
            <button type="button" className="min-h-8 rounded-[2px] px-2 underline underline-offset-4 hover:opacity-80" onClick={() => { t.action!.run(); dismiss(t.id); }}>
              {t.action.label}
            </button>
          )}
          <button type="button" aria-label="알림 닫기" className="grid size-8 place-items-center opacity-70 hover:opacity-100" onClick={() => dismiss(t.id)}>
            <X size={15} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { setPalette, openNew } = useUi();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // 피규어를 고치던 중에 다른 것을 열면 쓰던 내용이 사라진다
        if (!dialogOpen()) setPalette(true);
      } else if (e.key === '/' && !isTyping(e.target) && !dialogOpen()) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPalette]);
  const active = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:bg-raise focus:p-3">본문으로 건너뛰기</a>
      <div className="lg:flex">
        <div className="sticky top-0 z-40 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-line bg-panel lg:flex">
          <div className="space-y-2.5 px-4 pb-4 pt-6">
            <Link href="/" className="mb-4 block px-2 text-[21px] font-extrabold tracking-[-0.04em]">Figure-DB</Link>
            <button type="button" onClick={() => setPalette(true)} className="flex min-h-[38px] w-full items-center gap-2 rounded-ctl border border-line2 bg-raise px-3 text-[14px] text-ink3 hover:border-ink3">
              <Search size={16} aria-hidden /> 찾기
              <kbd className="ml-auto font-sans text-[12px]">Ctrl K</kbd>
            </button>
            <Button variant="solid" icon={Plus} className="w-full" onClick={() => openNew()}>피규어 추가</Button>
          </div>
          <nav aria-label="주 메뉴" className="px-4">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={clsx('flex min-h-10 items-center gap-3 rounded-ctl px-2.5 text-[14.5px] transition-colors', active(n.href) ? 'bg-marksoft font-bold text-ink' : 'text-ink2 hover:bg-sunk hover:text-ink')}>
                <n.icon size={18} strokeWidth={active(n.href) ? 2.2 : 1.8} aria-hidden />
                {n.label}
              </Link>
            ))}
          </nav>
          <Suspense><Works /></Suspense>
          <div className="mt-auto flex items-center justify-between border-t border-line px-4 py-2 pl-6.5 text-[13px] text-ink3">화면 밝기<ThemeButton /></div>
        </div>
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-50 border-b border-line bg-wall lg:hidden">
            <div className="flex h-14 items-center gap-1.5 px-4">
              <Link href="/" className="mr-auto shrink-0 text-[20px] font-extrabold tracking-[-0.04em]">Figure-DB</Link>
              <IconButton label="찾기" icon={Search} onClick={() => setPalette(true)} />
              <ThemeButton />
              <Button variant="solid" icon={Plus} onClick={() => openNew()} aria-label="피규어 추가">
                <span className="hidden sm:inline">피규어 추가</span>
              </Button>
            </div>
          </header>
          <main id="main" className="px-4 pb-28 pt-6 lg:px-8 lg:pb-16 lg:pt-8 wide:px-12">{children}</main>
        </div>
        <Inspector />
      </div>
      <nav aria-label="주 메뉴" className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-7 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? 'page' : undefined} className={clsx('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11.5px]', active(n.href) ? 'font-bold text-ink' : 'font-medium text-ink3')}>
            <n.icon size={19} strokeWidth={active(n.href) ? 2.3 : 1.8} aria-hidden />
            {n.label}
          </Link>
        ))}
      </nav>
      <CommandPalette />
      <FigureSheet />
      <Toasts />
    </>
  );
}

/** 메뉴 아래에 늘 보이는 작품 목록. 많이 모은 작품부터 */
function Works() {
  const figures = useFigures();
  const tone = useTones();
  const path = usePathname();
  const params = useSearchParams();
  const now = params.get('series');
  // 굿즈 탭을 보는 동안에는 굿즈의 작품을 센다
  const goods = path === '/collection' && parseQuery(new URLSearchParams(params)).tab === 'goods';
  const works = useMemo(() => {
    const m = new Map<string, FigureView[]>();
    for (const f of figures) if (f.series && f.status !== 'sold' && isGoods(f) === goods) m.set(f.series, [...(m.get(f.series) ?? []), f]);
    return [...m].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'));
  }, [figures, goods]);
  // 다른 곳에서 고른 작품도 목록에서 바로 보이게 한다
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = list.current;
    const on = ul?.querySelector<HTMLElement>('[aria-current]');
    if (!ul || !on) return;
    const [a, b] = [ul.getBoundingClientRect(), on.getBoundingClientRect()];
    if (b.top < a.top || b.bottom > a.bottom) ul.scrollTop += b.top - a.top - (a.height - b.height) / 2;
  }, [now, path, works.length]);
  if (!works.length) return null;
  return (
    <nav aria-label="작품" className="mt-5 flex min-h-0 flex-col border-t border-line pt-4">
      <h2 className="px-6.5 pb-1.5 text-[13px] text-ink3">작품</h2>
      <ul ref={list} className="min-h-0 overflow-y-auto px-4 pb-3">
        {works.map(([name, items]) => {
          const on = path === '/collection' && now === name;
          const face = picturesFirst(items.filter((f) => f.status === 'owned').concat(items))[0];
          return (
            <li key={name}>
              <Link href={`/collection?${goods ? 'tab=goods&' : ''}series=${encodeURIComponent(name)}`} aria-current={on ? 'true' : undefined} className={clsx('flex min-h-11 items-center gap-2.5 rounded-ctl px-2 py-1 transition-colors', on ? 'bg-marksoft font-bold' : 'hover:bg-sunk')}>
                {/* 사진이 하나도 없는 작품은 작품 이름의 첫 글자를 쓴다 */}
                <span aria-hidden className="w-9 shrink-0"><Cover figure={{ ...face, status: undefined, ...(!hasPicture(face) && { character: name }) }} tone={tone(name)} title={false} /></span>
                <span className="min-w-0 flex-1 truncate text-[13.5px]">{name}</span>
                <span className="num text-[12.5px] font-normal text-ink3">{items.length}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function AppShell({ children, initial }: { children: ReactNode; initial: { figures: FigureView[]; cabinets: Cabinet[]; scenes: SceneSummary[]; settings: Settings } }) {
  const [qc] = useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true } } });
    for (const [k, v] of Object.entries(initial)) {
      c.setQueryDefaults([k], { queryFn: SHARED[k as keyof typeof SHARED] as () => Promise<unknown> });
      c.setQueryData([k], v);
    }
    return c;
  });
  return (
    <QueryClientProvider client={qc}>
      <UiProvider>
        <Shell>{children}</Shell>
      </UiProvider>
    </QueryClientProvider>
  );
}
