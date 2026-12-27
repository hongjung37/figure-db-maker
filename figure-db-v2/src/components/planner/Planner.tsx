'use client';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Check, Inbox, LayoutTemplate, Maximize2, Redo2, Search, TriangleAlert, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, errorText } from '@/client/api';
import { useAutosave } from '@/client/autosave';
import { useCabinets, useFigures } from '@/client/data';
import { dialogOpen, isTyping, useHistory } from '@/client/history';
import { dismissKey, toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { displayName, isGoods, type Cabinet, type FigureView, type Placement } from '@/lib/domain';
import { cameFrom, follow, samePlacements, type Layout } from '@/lib/layout';
import { arrange, checkPlacements, dimsOf, efficiency, snap, STRATEGY_LABEL, type Dims, type Strategy } from '@/lib/planner';
import { josa, searchScore } from '@/lib/text';
import { cabinetSize, CabinetView } from '../CabinetView';
import { FigureArt } from '../FigureArt';
import { Button, Checkbox, IconButton } from '../ui';
import { TopView } from './TopView';

interface Drag {
  id: string;
  /** 잡은 지점이 피규어 폭·높이의 어디인지 0..1 */
  gx: number;
  gy: number;
  px: number;
  py: number;
  sx: number;
  sy: number;
  active: boolean;
  from: 'tray' | 'shelf';
  touch: boolean;
}

const saveFailed = (e: unknown) => toast(`저장하지 못했습니다. ${errorText(e)}`, { tone: 'error' });

export function Planner({ cabinet, initialFigure }: { cabinet: Cabinet; initialFigure?: string }) {
  const qc = useQueryClient();
  const figures = useFigures();
  const cabinets = useCabinets();
  const { openFigure } = useUi();
  const hist = useHistory<Layout>({ here: cabinet.placements, away: [] });
  const { set, sync } = hist;
  const layout = hist.value;
  const list = layout.here;
  const byId = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  const dims = useMemo(() => new Map<string, Dims>(figures.map((f) => [f.id, dimsOf(f)])), [figures]);
  const owned = useMemo(() => figures.filter((f) => f.status === 'owned'), [figures]);
  // 굿즈는 대개 진열장에 두지 않는다. 아크릴 스탠드처럼 놓고 싶은 것은 이름으로 찾았을 때만 보여 준다
  const hasGoods = owned.some(isGoods);
  const elsewhere = useMemo(() => new Map(cabinets.filter((c) => c.id !== cabinet.id).flatMap((c) => c.placements.map((p) => [p.figureId, { name: c.name, at: p }] as const))), [cabinets, cabinet.id]);
  const [selected, setSelected] = useState<string | null>(initialFigure && list.some((p) => p.figureId === initialFigure) ? initialFigure : null);
  const [tierId, setTierId] = useState(() => list.find((p) => p.figureId === initialFigure)?.tierId ?? cabinet.tiers[0].id);
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  const [withRest, setWithRest] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const name = useCallback((id: string) => (byId.has(id) ? displayName(byId.get(id)!) : '피규어'), [byId]);
  const cab = useMemo(() => ({ ...cabinet, placements: list }), [cabinet, list]);
  const issues = useMemo(() => checkPlacements(cabinet, list, dims, name), [cabinet, list, dims, name]);
  const eff = useMemo(() => efficiency(cabinet, list, dims), [cabinet, list, dims]);
  const placed = new Set(list.map((p) => p.figureId));
  const errors = [...issues].filter(([, v]) => v.some((i) => i.severity === 'error'));
  const tray = owned.filter((f) => !placed.has(f.id) && (!q.trim() ? !isGoods(f) : searchScore(q, [f.character, f.name, f.series]) > 0)).sort((a, b) => Number(elsewhere.has(a.id)) - Number(elsewhere.has(b.id)) || dims.get(b.id)!.h - dims.get(a.id)!.h);
  const free = owned.filter((f) => !isGoods(f) && !placed.has(f.id) && !elsewhere.has(f.id));

  // ───────── 저장
  /** 여기에 놓은 채로 저장한 적이 있어, 되돌리면 서버에서도 원래 자리로 보내야 하는 것 */
  const taken = useRef(new Set<string>());
  const { state, flush, rebase, latest } = useAutosave(layout, useCallback(async (want: Layout) => {
    const back = want.away.filter((p) => taken.current.has(p.figureId));
    for (const p of want.here) taken.current.add(p.figureId);
    await api(`/api/cabinets/${cabinet.id}/placements`, { method: 'PUT', keepalive: true, json: { placements: want.here, back } });
    for (const p of back) taken.current.delete(p.figureId);
    void qc.invalidateQueries({ queryKey: ['figures'] });
    void qc.invalidateQueries({ queryKey: ['cabinets'] });
  }, [cabinet.id, qc]), { delay: 400, onError: saveFailed });
  /** 화면 쪽 데이터에 마지막으로 적었거나 거기서 받은 배치. 이것과 다르면 밖에서 바뀐 것이다 */
  const known = useRef(cabinet.placements);
  // 삭제, 판매, 그 되돌리기, 다른 탭의 변경처럼 이 화면 밖에서 바뀐 배치를 받아들인다. 받지 않으면 다음 저장이 그것을 지운다
  useEffect(() => {
    const now = cabinet.placements;
    if (samePlacements(now, known.current)) return;
    const c = rebase((saved) => follow(saved.here, now));
    if (!c) return;
    known.current = now;
    sync(c);
  }, [cabinet.placements, rebase, sync]);
  const first = useRef(layout);
  useEffect(() => {
    if (layout === first.current) return;
    first.current = layout;
    known.current = layout.here;
    // 저장이 끝나기 전에 다른 진열장이나 홈으로 가도 방금 놓은 모습이 보이도록 화면 쪽 데이터를 먼저 맞춘다
    const ours = new Set([...layout.here, ...layout.away].map((p) => p.figureId));
    qc.setQueryData<Cabinet[]>(['cabinets'], (l) => l?.map((c) => ({ ...c, placements: c.id === cabinet.id ? layout.here : [...c.placements.filter((p) => !ours.has(p.figureId)), ...layout.away.filter((p) => c.tiers.some((t) => t.id === p.tierId))] })));
  }, [layout, qc, cabinet.id]);

  const setHere = useCallback((here: Placement[]) => set({ ...latest.current, here }), [set, latest]);
  const put = useCallback((p: Placement) => {
    const other = elsewhere.get(p.figureId);
    const not = (x: Placement) => x.figureId !== p.figureId;
    set({ here: [...latest.current.here.filter(not), p], away: latest.current.away.filter(not) }, other && cameFrom(other.at));
    setSelected(p.figureId);
    setTierId(p.tierId);
    if (other) toast(`${josa(name(p.figureId), '을/를')} ${other.name}에서 옮겨 왔습니다`);
  }, [set, latest, elsewhere, name]);
  const take = useCallback((id: string) => {
    setHere(latest.current.here.filter((x) => x.figureId !== id));
    setSelected((s) => (s === id ? null : s));
  }, [setHere, latest]);

  // ───────── 끌어 놓기
  const target = useCallback((d: Drag): Placement | null => {
    const s = dims.get(d.id);
    if (!s) return null;
    let best: { el: HTMLElement; r: DOMRect; dy: number } | null = null;
    const cx = (r: DOMRect) => d.px >= r.left - 30 && d.px <= r.right + 30;
    for (const el of wrap.current?.querySelectorAll<HTMLElement>('[data-tier]') ?? []) {
      const r = el.getBoundingClientRect();
      if (!cx(r)) continue;
      const dy = d.py < r.top ? r.top - d.py : d.py > r.bottom ? d.py - r.bottom : 0;
      if (dy < 26 && (!best || dy < best.dy)) best = { el, r, dy };
    }
    if (!best) return null;
    const tier = cabinet.tiers.find((t) => t.id === best.el.dataset.tier)!;
    const x = ((d.px - best.r.left) / best.r.width) * cabinet.width - s.w * d.gx;
    const old = latest.current.here.find((p) => p.figureId === d.id);
    const z = old?.tierId === tier.id ? old.z : Math.max(0, (cabinet.depth - s.d) / 2);
    return snap(cabinet, tier, latest.current.here, dims, { figureId: d.id, tierId: tier.id, x, z });
  }, [cabinet, dims]);
  const start = (id: string, e: React.PointerEvent, from: Drag['from']) => {
    if (e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    setDrag({ id, gx: from === 'tray' ? 0.5 : (e.clientX - r.left) / r.width, gy: from === 'tray' ? 0.7 : (e.clientY - r.top) / r.height, px: e.clientX, py: e.clientY, sx: e.clientX, sy: e.clientY, active: false, from, touch: e.pointerType === 'touch' });
  };
  const ghost = drag?.active ? target(drag) : null;
  const overTray = drag?.active && drag.from === 'shelf' && !ghost;
  const dragging = !!drag;
  const live = useRef({ drag, target, put, take, drop: (_id: string) => {} });
  live.current = { drag, target, put, take, drop: (id) => void (byId.has(id) && dropInto(byId.get(id)!)) };
  useEffect(() => {
    if (!dragging) return;
    const at = (d: Drag, e: PointerEvent): Drag => ({ ...d, px: e.clientX, py: e.clientY, active: d.active || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5 });
    const move = (e: PointerEvent) => setDrag((d) => d && at(d, e));
    const up = (e: PointerEvent) => {
      const { drag: last, target: t, put: p, take: k, drop } = live.current;
      setDrag(null);
      if (!last) return;
      // 빠르게 끌면 마지막 움직임이 아직 그려지지 않았을 수 있어 손을 뗀 위치로 판단한다
      const d = at(last, e);
      if (!d.active) {
        if (d.from === 'shelf') {
          setSelected(d.id);
          const here = latest.current.here.find((x) => x.figureId === d.id);
          if (here) setTierId(here.tierId);
        } else if (d.touch) drop(d.id); // 손가락으로는 끌기 어려우니 톡 치면 빈자리에 놓는다
        return;
      }
      const to = t(d);
      const old = latest.current.here.find((x) => x.figureId === d.id);
      if (to && !(old && old.tierId === to.tierId && Math.abs(old.x - to.x) < 0.05)) p(to);
      else if (!to && d.from === 'shelf') k(d.id);
    };
    const cancel = (e: Event) => (e instanceof KeyboardEvent && e.key !== 'Escape' ? undefined : setDrag(null));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', cancel);
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', cancel);
      document.body.style.userSelect = '';
    };
  }, [dragging]);

  /** 끌지 않고 놓기: 지금 보는 층의 가장 넓은 빈자리로 보낸다 */
  const dropInto = (f: FigureView) => {
    const s = dims.get(f.id)!;
    const order = [cabinet.tiers.find((t) => t.id === tierId)!, ...cabinet.tiers.filter((t) => t.id !== tierId)];
    for (const t of order) {
      const u = eff.tiers.find((x) => x.tierId === t.id)!;
      if (s.h <= t.height && u.gap >= s.w) return put({ figureId: f.id, tierId: t.id, x: Math.round((u.gapX + (u.gap - s.w) / 2) * 10) / 10, z: Math.max(0, (cabinet.depth - s.d) / 2) });
    }
    toast(`${josa(displayName(f), '이/가')} 들어갈 빈자리가 없습니다. 끌어다 놓으면 겹쳐서라도 놓을 수 있습니다`, { tone: 'error' });
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || dialogOpen()) return;
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const stop = () => e.preventDefault();
      if (mod && k === 'z') return stop(), e.shiftKey ? hist.redo() : hist.undo();
      if (mod && k === 'y') return stop(), hist.redo();
      if (mod || e.altKey || !selected) return;
      const p = latest.current.here.find((x) => x.figureId === selected);
      const s = dims.get(selected);
      if (!p || !s) return;
      if (k === 'escape') return setSelected(null);
      if (k === 'delete' || k === 'backspace') return stop(), take(selected);
      const step = e.shiftKey ? 5 : 0.5;
      const cl = (v: number, max: number) => Math.round(Math.max(0, Math.min(Math.max(0, max), v)) * 10) / 10;
      const next = { arrowleft: { ...p, x: cl(p.x - step, cabinet.width - s.w) }, arrowright: { ...p, x: cl(p.x + step, cabinet.width - s.w) }, arrowup: { ...p, z: cl(p.z + step, cabinet.depth - s.d) }, arrowdown: { ...p, z: cl(p.z - step, cabinet.depth - s.d) } }[k];
      if (next) return stop(), setHere(latest.current.here.map((x) => (x.figureId === selected ? next : x)));
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [hist, setHere, latest, selected, dims, take, cabinet]);

  // 정렬 알림의 되돌리기는 마지막 동작을 되돌리므로 정렬 바로 뒤에만 맞다. 배치가 또 바뀌거나 이 진열장을 떠나면 알림을 치운다
  const sorted = useRef(false);
  useEffect(() => {
    if (!sorted.current) dismissKey('arrange');
    sorted.current = false;
  }, [layout]);
  useEffect(() => () => dismissKey('arrange'), []);
  const sortBy = (s: Strategy) => {
    const pool = [...list.map((p) => byId.get(p.figureId)).filter((f): f is FigureView => !!f), ...(withRest ? free : [])];
    if (!pool.length) return toast('먼저 피규어를 놓아 주세요');
    const r = arrange(cabinet, pool, s);
    sorted.current = true;
    setHere(r.placements);
    setSelected(null);
    toast(`${josa(STRATEGY_LABEL[s], '으로/로')} ${r.placements.length}개를 정리했습니다${r.unplaced.length ? `. ${r.unplaced.length}개는 자리가 없어 내려놓았습니다` : ''}`, { key: 'arrange', action: { label: '되돌리기', run: hist.undo } });
  };

  const size = cabinetSize(cabinet);
  const cur = selected ? list.find((p) => p.figureId === selected) : null;
  const curF = cur && byId.get(cur.figureId);
  const tierIndex = cabinet.tiers.findIndex((t) => t.id === tierId);
  const g = ghost && dims.get(ghost.figureId);
  const ghostBad = ghost ? checkPlacements(cabinet, [...list.filter((p) => p.figureId !== ghost.figureId), ghost], dims, name).get(ghost.figureId)?.filter((i) => i.severity === 'error') : undefined;

  return (
    // 넓은 화면에서는 위에서 본 모습을 오른쪽 위로 옮겨, 진열장을 화면 높이만큼 키우고도 둘을 함께 본다
    <div className="mt-5 grid gap-6 lg:grid-cols-[230px_minmax(0,1fr)_300px] lg:grid-rows-[auto_1fr] lg:gap-y-0 wide:grid-cols-[clamp(340px,16vw,520px)_minmax(0,1fr)_clamp(560px,25vw,920px)] wide:gap-x-10">
      {/* 꺼내 놓을 피규어 */}
      <aside aria-label="미배치 피규어" className={clsx('order-2 rounded-ctl transition-colors lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1', overTray && 'bg-marksoft outline-2 outline-dashed outline-mark')}>
        <h2 className="flex items-center gap-2 text-[17px]"><Inbox size={17} className="text-ink3" aria-hidden />놓을 피규어 <span className="num font-sans text-[14px] font-normal text-ink2">{free.length}</span></h2>
        <div className="relative mt-2">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
          <input aria-label="놓을 피규어 찾기" className="field pl-9!" placeholder={hasGoods ? '찾기 (굿즈 포함)' : '찾기'} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {overTray ? <p className="py-8 text-center font-semibold text-accent">여기에 놓으면 선반에서 내립니다</p> : (
          <ul className="mt-2 grid max-h-[62dvh] grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-4 lg:grid-cols-2 wide:max-h-[calc(100dvh-240px)] wide:grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
            {tray.map((f) => {
              const s = dims.get(f.id)!;
              return (
                <li key={f.id}>
                  <button type="button" onPointerDown={(e) => start(f.id, e, 'tray')} onKeyDown={(e) => e.key === 'Enter' && dropInto(f)} onDoubleClick={() => dropInto(f)} title="끌어서 놓거나 두 번 눌러 빈자리에 놓기" className={clsx('flex w-full cursor-grab touch-pan-y flex-col items-center rounded-ctl px-1 pb-2 pt-3 text-center hover:bg-sunk', drag?.id === f.id && 'opacity-30')}>
                    <FigureArt figure={f} className="h-20 w-full" />
                    <span className="mt-1.5 w-full truncate text-[14px] font-semibold leading-tight">{displayName(f)}</span>
                    <span className="num w-full truncate text-[12px] text-ink2">{elsewhere.get(f.id)?.name ?? `${s.w}×${s.h}cm${s.guessed ? '?' : ''}`}</span>
                  </button>
                </li>
              );
            })}
            {!tray.length && <li className="col-span-full py-6 text-[14px] text-ink2">{q ? '찾은 피규어가 없습니다' : '보유한 피규어를 모두 놓았습니다'}</li>}
          </ul>
        )}
      </aside>

      {/* 진열장 */}
      <section aria-label={`${cabinet.name} 정면`} className="order-1 min-w-0 lg:order-none lg:col-start-2 lg:row-start-1 wide:row-span-2">
        <div className="mb-3 flex min-h-9 flex-wrap items-center gap-1">
          <IconButton label="되돌리기 (Ctrl+Z)" icon={Undo2} disabled={!hist.canUndo} onClick={hist.undo} />
          <IconButton label="다시 하기 (Ctrl+Shift+Z)" icon={Redo2} disabled={!hist.canRedo} onClick={hist.redo} />
          <span className="num ml-2 text-[14px] text-ink2">{cabinet.width}×{cabinet.depth}cm, {cabinet.tiers.length}층</span>
          {errors.length ? <span className="ml-3 flex items-center gap-1.5 text-[14px] font-semibold text-red"><TriangleAlert size={15} aria-hidden />{errors.length}개가 맞지 않습니다</span> : list.length > 0 && <span className="ml-3 flex items-center gap-1.5 text-[14px] font-semibold text-accent"><Check size={15} aria-hidden />모두 잘 들어갑니다</span>}
          <span role="status" className="ml-auto text-[13.5px] text-ink2">{state === 'saved' ? '저장됨' : state === 'saving' ? '저장 중' : <button type="button" className="font-semibold text-red underline" onClick={() => void flush().catch(saveFailed)}>저장 실패, 다시 시도</button>}</span>
        </div>
        <div ref={wrap} className="mx-auto [--fit:740px] lg:pb-6 wide:[--fit:max(740px,calc(100dvh-250px))]" style={{ maxWidth: `min(100%, calc(var(--fit) * ${size.w / size.h}))` }}>
          <CabinetView
            cabinet={cab}
            figures={byId}
            issues={issues}
            selected={selected}
            hidden={drag?.active ? drag.id : null}
            onPick={(id, e) => {
              if (e.type === 'pointerdown') start(id, e as React.PointerEvent, 'shelf');
              // 키보드(Enter)로 누른 클릭은 좌표가 없다
              else if ((e as React.MouseEvent).detail === 0) {
                setSelected(id);
                setTierId(list.find((p) => p.figureId === id)!.tierId);
              }
            }}
            tierProps={(tid) => ({
              overlay: (
                <>
                  <button type="button" tabIndex={-1} aria-hidden onClick={() => { setTierId(tid); setSelected(null); }} className={clsx('absolute inset-0 transition-shadow', tid === tierId && 'shadow-[inset_0_0_0_2px_var(--mark)]')} />
                  {ghost?.tierId === tid && g && (
                    <span className={clsx('pointer-events-none absolute bottom-0 z-40 border-2 border-dashed', ghostBad?.length ? 'border-[#d8413e] bg-[#d8413e]/20' : 'border-mark bg-mark/15')} style={{ left: `${(ghost.x / cabinet.width) * 100}%`, width: `${(g.w / cabinet.width) * 100}%`, height: `${(g.h / cabinet.tiers.find((t) => t.id === tid)!.height) * 100}%` }}>
                      {!!ghostBad?.length && <b className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap rounded-[3px] bg-[#b92f2d] px-1.5 py-0.5 text-[12px] text-white">{ghostBad[0].text}</b>}
                    </span>
                  )}
                </>
              ),
            })}
          />
        </div>
      </section>

      <section aria-label="위에서 본 모습" className="order-1 min-w-0 lg:order-none lg:col-start-2 lg:row-start-2 wide:col-start-3 wide:row-start-1 wide:mb-8">
        <TopView cabinet={cabinet} tierId={tierId} label={`${tierIndex + 1}층을 위에서 본 모습`} placements={list} dims={dims} figures={byId} issues={issues} selected={selected} onSelect={setSelected} onMove={(p) => setHere(latest.current.here.map((x) => (x.figureId === p.figureId ? p : x)))} />
      </section>

      {/* 요약과 도구 */}
      <aside aria-label="배치 요약" className="order-3 space-y-7 lg:order-none lg:col-start-3 lg:row-span-2 lg:row-start-1 wide:row-span-1 wide:row-start-2">
        {curF && cur ? (
          <section>
            <div className="flex items-start gap-3">
              <FigureArt figure={curF} className="h-24 w-16" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[19px]">{displayName(curF)}</h2>
                <p className="num text-[13.5px] text-ink2">폭 {dims.get(curF.id)!.w} 깊이 {dims.get(curF.id)!.d} 높이 {dims.get(curF.id)!.h}cm</p>
                <p className="num text-[13.5px] text-ink2">왼쪽에서 {cur.x}cm, 앞에서 {cur.z}cm</p>
              </div>
              <IconButton label="선택 해제" icon={X} onClick={() => setSelected(null)} />
            </div>
            {issues.get(curF.id)?.map((i, n) => <p key={n} className={clsx('mt-2 flex items-center gap-1.5 text-[14px] font-semibold', i.severity === 'error' ? 'text-red' : 'text-amber')}><TriangleAlert size={15} aria-hidden />{i.text}</p>)}
            <div className="mt-3 flex gap-2"><Button size="sm" icon={Maximize2} onClick={() => openFigure(curF.id)}>열기</Button><Button size="sm" onClick={() => take(curF.id)}>선반에서 내리기</Button></div>
            <p className="mt-2 text-[13px] text-ink2">화살표로 0.5cm씩 움직입니다. 위아래는 깊이입니다.</p>
          </section>
        ) : null}
        <section>
          <h2 className="text-[17px]">공간 효율</h2>
          <p className="mt-1 text-[14.5px] text-ink2">바닥의 <b className="num text-[20px] text-ink">{Math.round(eff.floor * 100)}%</b>를 쓰고 있습니다. 부피로는 <span className="num">{Math.round(eff.volume * 100)}%</span>입니다.</p>
          <ul className="mt-3 space-y-1">
            {eff.tiers.map((t, i) => (
              <li key={t.tierId}>
                <button type="button" aria-pressed={t.tierId === tierId} onClick={() => setTierId(t.tierId)} className={clsx('w-full rounded-ctl px-2 py-1.5 text-left', t.tierId === tierId ? 'bg-sunk' : 'hover:bg-sunk')}>
                  <span className="num flex justify-between text-[14px]"><span className="font-semibold">{i + 1}층 <span className="font-normal text-ink2">{t.count}개</span></span><span>{Math.round(t.floor * 100)}%</span></span>
                  <span className="mt-1 block h-[5px] bg-line"><span className="block h-full bg-mark transition-[width]" style={{ width: `${t.floor * 100}%` }} /></span>
                  <span className="num mt-1 block text-[12.5px] text-ink2">가장 넓은 빈자리 {Math.round(t.gap * 10) / 10}cm{t.count > 0 && (t.headroom >= 0 ? `, 위 여유 ${Math.round(t.headroom * 10) / 10}cm` : `, 높이 ${Math.round(-t.headroom * 10) / 10}cm 모자람`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="flex items-center gap-2 text-[17px]"><LayoutTemplate size={17} className="text-ink3" aria-hidden />정렬 도우미</h2>
          <p className="mt-1 text-[14px] text-ink2">높이와 폭이 맞는 층을 찾아 다시 놓습니다.</p>
          <div className="mt-2 grid grid-cols-3 gap-2">{(Object.keys(STRATEGY_LABEL) as Strategy[]).map((s) => <Button key={s} size="sm" onClick={() => sortBy(s)}>{STRATEGY_LABEL[s]}</Button>)}</div>
          <div className="mt-1.5"><Checkbox label={`미배치 ${free.length}개도 함께 놓기`} checked={withRest} onChange={setWithRest} /></div>
        </section>
      </aside>

      {drag?.active && byId.get(drag.id) && createPortal(<Ghost drag={drag} f={byId.get(drag.id)!} d={dims.get(drag.id)!} pxPerCm={(wrap.current?.clientWidth ?? 600) / size.w} />, document.body)}
    </div>
  );
}

function Ghost({ drag, f, d, pxPerCm }: { drag: Drag; f: FigureView; d: Dims; pxPerCm: number }) {
  const w = d.w * pxPerCm;
  const h = d.h * pxPerCm;
  return <div className="pointer-events-none fixed left-0 top-0 z-[90] opacity-90" style={{ width: w, height: h, transform: `translate(${drag.px - w * drag.gx}px, ${drag.py - h * drag.gy}px)` }}><FigureArt figure={f} className="size-full" /></div>;
}
