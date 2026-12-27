'use client';
import { clsx } from 'clsx';
import { ArrowDownUp, LayoutGrid, ListMusic, Plus, Ruler, Search, SlidersHorizontal, Table2, X } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useFigures, useIgnoredPairs, useSettings, useTones, useUnshot } from '@/client/data';
import { toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { picturesFirst } from '@/lib/cover';
import { CATEGORY_LABEL, dateLabel, isGoods, NO_SELECTION, SELECTIONS, STATUS_LABEL, STATUSES, won, type Category, type Status } from '@/lib/domain';
import { findDuplicates, pairKey, type DupGroup } from '@/lib/duplicates';
import { byKind, heapOf, kindsOf } from '@/lib/goods';
import { FACETS, filterFigures, parseQuery, sortFigures, stringifyQuery, TAB_FACETS, type Facet, type Query, type SortKey, type Tab } from '@/lib/query';
import { josa } from '@/lib/text';
import type { FigureView } from '@/lib/domain';
import { Cover } from '../Cover';
import { Button, Empty, IconButton, Segmented, StatusBadge } from '../ui';
import { Covers, Lineup, Setlist } from './Gallery';
import { FigureTable } from './FigureTable';

const FACET_LABEL: Record<Facet, string> = { series: '작품', subtype: '종류', manufacturer: '제조사', category: '분류', scale: '스케일', shop: '구매처', selection: '필요 여부' };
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
const GOODS_SORTS = [
  { v: '', label: '종류별' },
  { v: 'createdAt:desc', label: '최근 추가순' },
  ...SORT_OPTIONS.filter((o) => /^(price|purchaseDate)/.test(o.v)),
  { v: 'name:asc', label: '이름순' },
  { v: 'series:asc', label: '작품별' },
  { v: 'quantity:desc', label: '많은 순' },
];
const NOUN: Record<Tab, string> = { figure: '피규어', goods: '굿즈' };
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

type View = 'gallery' | 'list' | 'table';

export function Collection() {
  const params = useSearchParams();
  const path = usePathname();
  const everything = useFigures();
  const { ignoredPairs } = useSettings();
  const { ids: unshotIds, down: photosDown } = useUnshot();
  const { openNew, picked, pick } = useUi();
  const tone = useTones();
  const [figureView, setFigureView] = usePref<View>('view', 'gallery');
  const [goodsView, setGoodsView] = usePref<View>('goods-view', 'table');
  const [size, setSize] = usePref<'even' | 'real'>('gallery-size', 'even');
  const [showFacets, setShowFacets] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const query = useMemo(() => parseQuery(new URLSearchParams(params)), [params]);
  const goods = query.tab === 'goods';
  const noun = NOUN[query.tab];
  const [view, setView] = goods ? [goodsView, setGoodsView] : [figureView, setFigureView];
  const tabs = useMemo(() => ({ figure: everything.filter((f) => !isGoods(f)), goods: everything.filter(isGoods) }), [everything]);
  const figures = tabs[query.tab];
  const add = (values: Partial<FigureView> = {}) => openNew({ values: { ...values, ...(goods && { category: 'goods' as const }) } });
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
  /** 사진 앱의 목록은 동기화한 때의 것이라, 지금도 가지고 있는 것만 남긴다. 아직 모르면 undefined */
  const unshot = useMemo(() => unshotIds && new Set(figures.filter((f) => f.status === 'owned' && unshotIds.has(f.id)).map((f) => f.id)), [figures, unshotIds]);
  const q = useDeferredValue(text);
  const list = useMemo(() => {
    const found = filterFigures(figures, { ...query, q }, dupIds, unshot);
    // 굿즈는 순서를 고르지 않으면 종류끼리 모아 둔다
    return goods && !query.sort.length ? byKind(found) : sortFigures(found, query.sort);
  }, [figures, goods, query, q, dupIds, unshot]);
  const heap = useMemo(() => heapOf(list), [list]);
  const kinds = useMemo(() => kindsOf(goods ? list : []), [goods, list]);
  const chips = useMemo(() => (goods ? kindsOf(filterFigures(figures, { ...query, q, facets: { ...query.facets, subtype: undefined } }, dupIds, unshot)) : new Map<string, never>()), [goods, figures, query, q, dupIds, unshot]);
  const counts = useMemo(() => {
    const base = filterFigures(figures, { ...query, q, status: [] }, dupIds, unshot);
    return Object.fromEntries(STATUSES.map((s) => [s, base.filter((f) => f.status === s).length])) as Record<Status, number>;
  }, [figures, query, q, dupIds, unshot]);
  /** 필요 여부를 하나라도 적었을 때만 단추를 보여 준다 */
  const wants = useMemo(() => {
    if (!figures.some((f) => f.selection)) return [];
    const base = filterFigures(figures, { ...query, q, facets: { ...query.facets, selection: undefined } }, dupIds, unshot);
    return SELECTIONS.map((v) => ({ v, n: base.filter((f) => f.selection === v).length }));
  }, [figures, query, q, dupIds, unshot]);
  /** 하나라도 있을 때만 단추를 보여 준다 */
  const unshotN = useMemo(() => (!goods && unshot?.size ? filterFigures(figures, { ...query, q, unshot: true }, dupIds, unshot).length : null), [goods, figures, query, q, dupIds, unshot]);
  const options = useMemo(
    () => Object.fromEntries(FACETS.map((k) => {
      const m = new Map<string, number>();
      for (const f of figures) m.set(f[k], (m.get(f[k]) ?? 0) + 1);
      return [k, [...m].sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1])];
    })) as Record<Facet, [string, number][]>,
    [figures],
  );
  const facetName = (k: Facet, v: string) => (v === '-' || !v ? (k === 'selection' ? NO_SELECTION : '미입력') : k === 'category' ? CATEGORY_LABEL[v as Category] : v);
  const facets = TAB_FACETS[query.tab];
  const activeFacets = facets.filter((k) => query.facets[k]);
  const filtered = !!text || query.status.length > 0 || activeFacets.length > 0 || query.dup || query.unshot;
  const clear = () => {
    typed.current = '';
    setText('');
    window.history.replaceState(null, '', goods ? `${path}?tab=goods` : path);
  };
  /** 찾던 말은 그대로 두고, 고른 작품은 옮겨 간 탭에도 있을 때만 남긴다 */
  const setTab = (tab: Tab) => {
    const { series } = query.facets;
    setQuery({ tab, status: [], dup: false, unshot: false, sort: [], facets: series && tabs[tab].some((f) => f.series === series) ? { series } : {} });
    setShowFacets(false);
  };
  const sortOptions = goods ? GOODS_SORTS : SORT_OPTIONS;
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

  if (!everything.length && !goods)
    return <Empty title="아직 피규어가 없습니다" action={<Button variant="solid" icon={Plus} onClick={() => openNew()}>첫 피규어 추가</Button>}>추가한 피규어가 여기에 재킷으로 한 장씩 꽂힙니다.</Empty>;

  const shown = list.slice(0, limit);
  const open = (id: string) => pick(id, list.map((f) => f.id));
  // 작품 하나만 보고 있으면 그 작품의 앨범처럼 머리글을 단다
  const album = query.facets.series && query.facets.series !== '-' ? figures.filter((f) => f.series === query.facets.series) : [];
  const head = album.length > 0 && !query.dup;
  return (
    <div>
      <div className={clsx('flex flex-wrap items-center gap-x-6 gap-y-3', head && 'mb-6')}>
        {!head && <h1 className="text-[32px] font-extrabold">컬렉션</h1>}
        <Segmented label="무엇을 볼지" value={query.tab} onChange={setTab} options={(['figure', 'goods'] as const).map((t) => ({ value: t, label: `${NOUN[t]} ${tabs[t].length}` }))} />
        {goods && <Button icon={Plus} className="ml-auto" onClick={() => add()}>굿즈 추가</Button>}
      </div>
      {head && <AlbumHead items={album} tone={tone(album[0].series)} />}
      {!figures.length ? (
        <Empty title={`아직 ${josa(noun, '이/가')} 없습니다`} action={<Button variant="solid" icon={Plus} onClick={() => add()}>첫 {noun} 추가</Button>}>{goods ? '키링, 아크릴, 책처럼 진열장 밖에 두는 것을 종류별로 적어 둡니다.' : '추가한 피규어가 여기에 재킷으로 한 장씩 꽂힙니다.'}</Empty>
      ) : (
      <>
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="-ml-3 mr-auto flex flex-wrap gap-x-5">
        <div role="group" aria-label="상태로 거르기" className="flex flex-wrap gap-x-1">
          {STATUSES.map((s) => {
            const on = query.status.includes(s);
            return (
              <button key={s} type="button" aria-pressed={on} onClick={() => setQuery({ status: on ? query.status.filter((x) => x !== s) : [...query.status, s] })} className={clsx('min-h-9 rounded-ctl px-3 text-[14.5px] font-semibold transition-colors', on ? 'bg-marksoft text-accent' : 'text-ink2 hover:bg-sunk')}>
                {STATUS_LABEL[s]} <span className="num font-normal">{counts[s]}</span>
              </button>
            );
          })}
        </div>
        {wants.length > 0 && (
          <div role="group" aria-label="필요 여부로 거르기" className="flex flex-wrap gap-x-1">
            {wants.map(({ v, n }) => {
              const on = query.facets.selection === v;
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => setQuery({ facets: { ...query.facets, selection: on ? undefined : v } })} className={clsx('min-h-9 rounded-ctl px-3 text-[14.5px] font-semibold transition-colors', on ? 'bg-marksoft text-accent' : 'text-ink2 hover:bg-sunk')}>
                  {v} <span className="num font-normal">{n}</span>
                </button>
              );
            })}
          </div>
        )}
        {(unshotN !== null || (query.unshot && unshot)) && (
          <button type="button" aria-pressed={query.unshot} onClick={() => setQuery({ unshot: !query.unshot })} className={clsx('min-h-9 rounded-ctl px-3 text-[14.5px] font-semibold transition-colors', query.unshot ? 'bg-marksoft text-accent' : 'text-ink2 hover:bg-sunk')}>
            안 찍음 <span className="num font-normal">{unshotN ?? 0}</span>
          </button>
        )}
        </div>
        <Segmented label="보기 방식" value={view} onChange={setView} options={[{ value: 'gallery', label: '재킷', icon: LayoutGrid }, { value: 'list', label: '목록', icon: ListMusic }, { value: 'table', label: '표', icon: Table2 }]} />
      </div>

      {query.unshot && !unshot && photosDown && <p className="mt-3 text-[14px] text-ink2">사진장을 읽지 못해 안 찍은 것만 고르지 못했습니다. 모두 보여 드립니다.</p>}

      {goods && chips.size > 1 && (
        <div role="group" aria-label="종류로 거르기" className="-ml-3 mt-1 flex flex-wrap gap-x-1">
          {[...chips].map(([k, h]) => {
            const on = query.facets.subtype === (k || '-');
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setQuery({ facets: { ...query.facets, subtype: on ? undefined : k || '-' } })} className={clsx('min-h-9 rounded-ctl px-3 text-[14.5px] transition-colors', on ? 'bg-marksoft font-semibold text-accent' : 'text-ink2 hover:bg-sunk')}>
                {k || '미입력'} <span className="num">{h.rows}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
          <input type="search" aria-label="컬렉션에서 찾기" className="field pl-9! [&::-webkit-search-cancel-button]:hidden" placeholder="이름, 작품, 메모, 초성" value={text} onChange={(e) => { typed.current = e.target.value; setText(e.target.value); setQuery({ q: e.target.value }); }} />
          {text && <IconButton label="검색어 지우기" icon={X} className="absolute right-0.5 top-1/2 -translate-y-1/2" onClick={() => { typed.current = ''; setText(''); setQuery({ q: '' }); }} />}
        </div>
        <Button icon={SlidersHorizontal} aria-expanded={showFacets} onClick={() => setShowFacets(!showFacets)}>거르기{activeFacets.length > 0 && <span className="num grid size-5 place-items-center rounded-full bg-mark text-[12px] text-btnink">{activeFacets.length}</span>}</Button>
        <label className="flex items-center">
          <span className="sr-only">정렬</span>
          <ArrowDownUp size={16} className="pointer-events-none -mr-7 ml-2.5 text-ink3" aria-hidden />
          <select className="field w-auto! pl-8!" value={sortOptions.some((o) => o.v === sortV) ? sortV : 'custom'} onChange={(e) => setQuery({ sort: parseQuery(new URLSearchParams({ sort: e.target.value })).sort })}>
            {sortOptions.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
            {!sortOptions.some((o) => o.v === sortV) && <option value="custom">직접 정한 순서</option>}
          </select>
        </label>
        {view === 'gallery' && !goods && <Button icon={Ruler} aria-pressed={size === 'real'} className={size === 'real' ? 'border-mark! bg-marksoft! text-accent' : ''} onClick={() => setSize(size === 'real' ? 'even' : 'real')}>실제 키 비율</Button>}
        {filtered && <Button variant="ghost" onClick={clear}>모두 지우기</Button>}
        <p className="num ml-auto text-[14px] text-ink2" aria-live="polite">{heap.quantity === heap.rows ? `${heap.rows}개` : `${heap.rows}줄에 ${heap.quantity}개`}, 구매가 합 {won(heap.price)}</p>
      </div>

      {/* 작품만 골랐을 때는 머리글이, 종류와 필요 여부는 위의 단추가 그 조건을 보여 준다 */}
      {(showFacets || activeFacets.some((k) => k !== 'subtype' && (k !== 'selection' || query.facets.selection === '-') && (k !== 'series' || !album.length))) && (
        <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-4 sm:grid-cols-3 lg:grid-cols-5">
          {facets.map((k) => (
            <label key={k} className="text-[13px] font-semibold text-ink2">
              {FACET_LABEL[k]}
              <select className={clsx('field mt-1 font-normal text-ink', query.facets[k] && 'border-mark!')} value={query.facets[k] ?? ''} onChange={(e) => setQuery({ facets: { ...query.facets, [k]: e.target.value || undefined } })}>
                <option value="">전체</option>
                {options[k].map(([v, n]) => <option key={v} value={v || '-'}>{facetName(k, v)} ({n})</option>)}
              </select>
            </label>
          ))}
        </div>
      )}

      {query.dup ? <DupReview groups={groups} onLeave={() => setQuery({ dup: false })} /> : groups.length > 0 && !filtered && <DupHint n={groups.length} noun={noun} onOpen={() => setQuery({ dup: true })} />}

      {!query.dup && (
        <div className="mt-6">
          {list.length === 0 ? (
            <Empty title={`조건에 맞는 ${josa(noun, '이/가')} 없습니다`} action={<><Button onClick={clear}>조건 모두 지우기</Button>{text && <Button variant="solid" icon={Plus} onClick={() => add({ name: text })}>{`"${text}" 추가`}</Button>}</>} />
          ) : view === 'gallery' ? (
            size === 'real' && !goods ? <Lineup list={shown} picked={picked?.id} onOpen={open} /> : <Covers list={shown} tone={tone} dupIds={dupIds} picked={picked?.id} onOpen={open} />
          ) : view === 'list' ? (
            <Setlist list={shown} tone={tone} dupIds={dupIds} picked={picked?.id} onOpen={open} grouped={query.sort[0]?.key === 'series'} />
          ) : (
            <FigureTable list={shown} all={list} sorts={query.sort} onSort={(sort) => setQuery({ sort })} options={options} tone={tone} kinds={goods && !query.sort.length ? kinds : undefined} goods={goods} />
          )}
          {limit < list.length && <div ref={more} className="py-8 text-center text-ink2">더 불러오는 중</div>}
        </div>
      )}
      </>
      )}
    </div>
  );
}

export type { SortKey };

const DupHint = ({ n, noun, onOpen }: { n: number; noun: string; onOpen: () => void }) => (
  <p className="mt-4 text-[14.5px] text-ink2">
    중복으로 보이는 {josa(noun, '이/가')} {n}쌍 있습니다. <button type="button" className="font-semibold text-amber underline underline-offset-4" onClick={onOpen}>비교하기</button>
  </p>
);

/** 작품 한 편의 머리글. 가진 것의 재킷을 겹쳐 세운다 */
function AlbumHead({ items, tone }: { items: FigureView[]; tone: number }) {
  const mine = items.filter((f) => f.status === 'owned');
  const days = mine.flatMap((f) => f.purchaseDate ?? []).sort();
  const span = days.length ? [...new Set([days[0], days.at(-1)!].map((d) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월`))].join('부터 ') : '';
  const shown = picturesFirst([...mine, ...items.filter((f) => f.status !== 'owned')]).slice(0, 5);
  return (
    <header className="flex flex-wrap items-end gap-x-9 gap-y-5">
      <div className="flex pr-2">
        {shown.map((f, i) => <span key={f.id} className={clsx('relative block w-[clamp(120px,15vw,210px)] shrink-0', i > 0 && '-ml-[clamp(84px,10.5vw,147px)]')} style={{ zIndex: 9 - i }}><Cover figure={f} tone={tone} behind={i > 0} className={i > 0 ? 'brightness-90' : ''} /></span>)}
      </div>
      <div className="min-w-0 flex-1 basis-[260px]">
        <p className="text-[13.5px] text-ink2">작품</p>
        <h1 className="mt-0.5 text-[clamp(28px,3.4vw,52px)] font-extrabold leading-[1.1]">{items[0].series}</h1>
        <p className="num mt-2 text-[14.5px] text-ink2">보유 {heapOf(mine).quantity}개{mine.some((f) => f.price != null) && `, 구매가 합 ${won(mine.reduce((n, f) => n + (f.price ?? 0), 0))}`}{span && `, ${span}${span.includes('부터') ? '까지' : ''} 들임`}</p>
      </div>
    </header>
  );
}

function DupReview({ groups, onLeave }: { groups: DupGroup<FigureView>[]; onLeave: () => void }) {
  const { pick } = useUi();
  const tone = useTones();
  const ignored = useIgnoredPairs();
  const ignore = async (g: DupGroup<FigureView>) => {
    const added = await ignored.add(g.items.flatMap((a, i) => g.items.slice(i + 1).map((b) => pairKey(a.id, b.id))));
    toast('의도한 중복으로 표시했습니다', { action: { label: '되돌리기', run: () => void ignored.remove(added) } });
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
                <button key={f.id} type="button" onClick={() => pick(f.id, g.items.map((x) => x.id))} className="flex items-center gap-4 rounded-ctl p-2 text-left hover:bg-sunk">
                  <span className="w-28 shrink-0"><Cover figure={f} tone={tone(f.series)} title={false} /></span>
                  <span className="space-y-0.5 text-[14px]">
                    <span className="block text-[17px] font-bold tracking-[-0.02em]">{f.name}</span>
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
