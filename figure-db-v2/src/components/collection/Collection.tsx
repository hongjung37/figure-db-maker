'use client';
import { clsx } from 'clsx';
import { ArrowDownUp, LayoutGrid, Plus, Ruler, Search, SlidersHorizontal, Table2, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useFigures, useSaveSettings, useSettings } from '@/client/data';
import { toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { CATEGORY_LABEL, dateLabel, STATUS_LABEL, STATUSES, won, type Category, type Status } from '@/lib/domain';
import { findDuplicates, pairKey, type DupGroup } from '@/lib/duplicates';
import { FACETS, filterFigures, parseQuery, sortFigures, stringifyQuery, type Facet, type Query, type SortKey } from '@/lib/query';
import type { FigureView } from '@/lib/domain';
import { FigureArt } from '../FigureArt';
import { Button, Empty, IconButton, Segmented, StatusBadge } from '../ui';
import { Gallery } from './Gallery';
import { FigureTable } from './FigureTable';

const FACET_LABEL: Record<Facet, string> = { series: '작품', manufacturer: '제조사', category: '분류', scale: '스케일', shop: '구매처' };
const SORT_OPTIONS: { v: string; label: string }[] = [
  { v: '', label: '최근 추가순' },
  { v: 'character:asc', label: '이름순' },
  { v: 'series:asc,height:desc', label: '작품별' },
  { v: 'price:desc', label: '비싼 순' },
  { v: 'price:asc', label: '싼 순' },
  { v: 'purchaseDate:desc', label: '최근 구매순' },
  { v: 'releaseDate:desc', label: '최근 발매순' },
  { v: 'height:desc', label: '키 큰 순' },
  { v: 'rating:desc', label: '평점 높은 순' },
];
const PAGE = 120;

function usePref<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const s = localStorage.getItem(key);
      if (s) setV(s as T);
    } catch {
      /* 저장소를 못 쓰면 기본값 */
    }
  }, [key]);
  return [v, (n) => { setV(n); try { localStorage.setItem(key, n); } catch { /* 이번 방문에만 적용 */ } }];
}

export function Collection() {
  const params = useSearchParams();
  const path = usePathname();
  const figures = useFigures();
  const { ignoredPairs } = useSettings();
  const { openNew } = useUi();
  const [view, setView] = usePref<'gallery' | 'table'>('view', 'gallery');
  const [size, setSize] = usePref<'even' | 'real'>('gallery-size', 'even');
  const [showFacets, setShowFacets] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const query = useMemo(() => parseQuery(new URLSearchParams(params)), [params]);
  const [text, setText] = useState(query.q);
  const typed = useRef(query.q);
  // 주소가 다른 곳(뒤로 가기, 대시보드 링크)에서 바뀌면 입력칸도 맞춘다
  useEffect(() => {
    if (query.q !== typed.current) {
      typed.current = query.q;
      setText(query.q);
    }
  }, [query.q]);
  const setQuery = (patch: Partial<Query>) => {
    const s = stringifyQuery({ ...query, q: text, ...patch });
    window.history.replaceState(null, '', s ? `${path}?${s}` : path);
    setLimit(PAGE);
  };

  const groups = useMemo(() => findDuplicates(figures, new Set(ignoredPairs)), [figures, ignoredPairs]);
  const dupIds = useMemo(() => new Set(groups.flatMap((g) => g.items.map((f) => f.id))), [groups]);
  const q = useDeferredValue(text);
  const list = useMemo(() => sortFigures(filterFigures(figures, { ...query, q }, dupIds), query.sort), [figures, query, q, dupIds]);
  const counts = useMemo(() => {
    const base = filterFigures(figures, { ...query, q, status: [] }, dupIds);
    return Object.fromEntries(STATUSES.map((s) => [s, base.filter((f) => f.status === s).length])) as Record<Status, number>;
  }, [figures, query, q, dupIds]);
  const options = useMemo(
    () => Object.fromEntries(FACETS.map((k) => {
      const m = new Map<string, number>();
      for (const f of figures) m.set(f[k], (m.get(f[k]) ?? 0) + 1);
      return [k, [...m].sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1])];
    })) as Record<Facet, [string, number][]>,
    [figures],
  );
  const facetName = (k: Facet, v: string) => (v === '-' || !v ? '미입력' : k === 'category' ? CATEGORY_LABEL[v as Category] : v);
  const activeFacets = FACETS.filter((k) => query.facets[k]);
  const filtered = !!text || query.status.length > 0 || activeFacets.length > 0 || query.dup;
  const clear = () => {
    typed.current = '';
    setText('');
    window.history.replaceState(null, '', path);
  };
  const sortV = query.sort.map((s) => `${s.key}:${s.dir}`).join(',');

  // 스크롤이 끝에 닿으면 더 그린다
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el || limit >= list.length) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setLimit((n) => n + PAGE), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, list.length]);

  if (!figures.length)
    return <Empty title="아직 피규어가 없습니다" action={<Button variant="solid" icon={Plus} onClick={() => openNew()}>첫 피규어 추가</Button>}>추가한 피규어가 이 선반에 하나씩 놓입니다.</Empty>;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-[30px]">컬렉션</h1>
        <div role="group" aria-label="상태로 거르기" className="flex flex-wrap gap-x-1">
          {STATUSES.map((s) => {
            const on = query.status.includes(s);
            return (
              <button key={s} type="button" aria-pressed={on} onClick={() => setQuery({ status: on ? query.status.filter((x) => x !== s) : [...query.status, s] })} className={clsx('min-h-9 rounded-ctl px-3 text-[14.5px] font-semibold transition-colors', on ? 'bg-glasssoft text-glass' : 'text-ink2 hover:bg-sunk')}>
                {STATUS_LABEL[s]} <span className="num font-normal">{counts[s]}</span>
              </button>
            );
          })}
        </div>
        <Segmented label="보기 방식" value={view} onChange={setView} options={[{ value: 'gallery', label: '갤러리', icon: LayoutGrid }, { value: 'table', label: '표', icon: Table2 }]} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
          <input type="search" aria-label="컬렉션에서 찾기" className="field pl-9! [&::-webkit-search-cancel-button]:hidden" placeholder="이름, 작품, 메모, 초성" value={text} onChange={(e) => { typed.current = e.target.value; setText(e.target.value); setQuery({ q: e.target.value }); }} />
          {text && <IconButton label="검색어 지우기" icon={X} className="absolute right-0.5 top-1/2 -translate-y-1/2" onClick={() => { typed.current = ''; setText(''); setQuery({ q: '' }); }} />}
        </div>
        <Button icon={SlidersHorizontal} aria-expanded={showFacets} onClick={() => setShowFacets(!showFacets)}>거르기{activeFacets.length > 0 && <span className="num grid size-5 place-items-center rounded-full bg-glassmark text-[12px] text-white">{activeFacets.length}</span>}</Button>
        <label className="flex items-center">
          <span className="sr-only">정렬</span>
          <ArrowDownUp size={16} className="pointer-events-none -mr-7 ml-2.5 text-ink3" aria-hidden />
          <select className="field w-auto! pl-8!" value={SORT_OPTIONS.some((o) => o.v === sortV) ? sortV : 'custom'} onChange={(e) => setQuery({ sort: parseQuery(new URLSearchParams({ sort: e.target.value })).sort })}>
            {SORT_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
            {!SORT_OPTIONS.some((o) => o.v === sortV) && <option value="custom">직접 정한 순서</option>}
          </select>
        </label>
        {view === 'gallery' && <Button icon={Ruler} aria-pressed={size === 'real'} className={size === 'real' ? 'border-glassmark! bg-glasssoft! text-glass' : ''} onClick={() => setSize(size === 'real' ? 'even' : 'real')}>실제 키 비율</Button>}
        {filtered && <Button variant="ghost" onClick={clear}>모두 지우기</Button>}
        <p className="num ml-auto text-[14px] text-ink2" aria-live="polite">{list.length}개, 구매가 합 {won(list.reduce((n, f) => n + (f.price ?? 0), 0))}</p>
      </div>

      {(showFacets || activeFacets.length > 0) && (
        <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-4 sm:grid-cols-3 lg:grid-cols-5">
          {FACETS.map((k) => (
            <label key={k} className="text-[13px] font-semibold text-ink2">
              {FACET_LABEL[k]}
              <select className={clsx('field mt-1 font-normal text-ink', query.facets[k] && 'border-glassmark!')} value={query.facets[k] ?? ''} onChange={(e) => setQuery({ facets: { ...query.facets, [k]: e.target.value || undefined } })}>
                <option value="">전체</option>
                {options[k].map(([v, n]) => <option key={v} value={v || '-'}>{facetName(k, v)} ({n})</option>)}
              </select>
            </label>
          ))}
        </div>
      )}

      {query.dup ? <DupReview groups={groups} onLeave={() => setQuery({ dup: false })} /> : groups.length > 0 && !filtered && <DupHint n={groups.length} onOpen={() => setQuery({ dup: true })} />}

      {!query.dup && (
        <div className="mt-7">
          {list.length === 0 ? (
            <Empty title="조건에 맞는 피규어가 없습니다" action={<><Button onClick={clear}>조건 모두 지우기</Button>{text && <Button variant="solid" icon={Plus} onClick={() => openNew({ values: { name: text } })}>{`"${text}" 추가`}</Button>}</>} />
          ) : view === 'gallery' ? (
            <Gallery list={list.slice(0, limit)} real={size === 'real'} dupIds={dupIds} />
          ) : (
            <FigureTable list={list.slice(0, limit)} all={list} sorts={query.sort} onSort={(sort) => setQuery({ sort })} options={options} />
          )}
          {limit < list.length && <div ref={more} className="py-8 text-center text-ink2">더 불러오는 중</div>}
        </div>
      )}
    </div>
  );
}

export type { SortKey };

const DupHint = ({ n, onOpen }: { n: number; onOpen: () => void }) => (
  <p className="mt-4 text-[14.5px] text-ink2">
    중복으로 보이는 피규어가 {n}쌍 있습니다. <button type="button" className="font-semibold text-amber underline underline-offset-4" onClick={onOpen}>비교하기</button>
  </p>
);

function DupReview({ groups, onLeave }: { groups: DupGroup<FigureView>[]; onLeave: () => void }) {
  const { openFigure } = useUi();
  const { ignoredPairs } = useSettings();
  const save = useSaveSettings();
  const ignore = async (g: DupGroup<FigureView>) => {
    const add = g.items.flatMap((a, i) => g.items.slice(i + 1).map((b) => pairKey(a.id, b.id)));
    await save({ ignoredPairs: [...new Set([...ignoredPairs, ...add])] });
    toast('의도한 중복으로 표시했습니다', { action: { label: '되돌리기', run: () => void save({ ignoredPairs }) } });
  };
  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[21px]">중복 확인</h2>
        <Button size="sm" onClick={onLeave}>전체 컬렉션으로</Button>
      </div>
      {groups.length === 0 && <Empty title="중복으로 보이는 피규어가 없습니다" />}
      <ul className="mt-3 divide-y divide-line border-y border-line">
        {groups.map((g) => (
          <li key={g.items[0].id} className="py-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{g.reason}</p>
              <Button size="sm" onClick={() => void ignore(g)}>일부러 여러 개 샀어요</Button>
            </div>
            <div className="flex flex-wrap gap-x-10 gap-y-4">
              {g.items.map((f) => (
                <button key={f.id} type="button" onClick={() => openFigure(f.id)} className="flex items-end gap-4 rounded-ctl p-2 text-left hover:bg-sunk">
                  <FigureArt figure={f} className="h-28 w-20" />
                  <span className="space-y-0.5 text-[14px]">
                    <span className="block font-display text-[17px] font-semibold">{f.name}</span>
                    <StatusBadge status={f.status} />
                    <span className="num block text-ink2">{won(f.price)}, {dateLabel(f.purchaseDate)}</span>
                    <span className="block text-ink2">{f.shop || '구매처 미입력'}, {f.hasBox == null ? '박스 모름' : f.hasBox ? '박스 있음' : '박스 없음'}</span>
                  </span>
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
