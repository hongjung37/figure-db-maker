'use client';
import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowLeft, Check, Eye, Keyboard, Maximize, Minus, PenLine, Plus, Redo2, ScanSearch, SquareDashed, Trash2, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, errorText } from '@/client/api';
import { track, useAutosave } from '@/client/autosave';
import { useFigures, useRefresh, useScene } from '@/client/data';
import { dialogOpen, isTyping, useHistory } from '@/client/history';
import { toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { displayName, uid, type Box, type Scene } from '@/lib/domain';
import { HANDLES, mergeDetections, MIN_BOX, moveRect, pinchView, rectFrom, resizeRect, zoomAt, type Handle, type Point, type View } from '@/lib/geometry';
import type { VisionBox, VisionStage } from '@/providers/types';
import { Button, Empty, IconButton, Modal, Segmented } from '../ui';
import { BoxPanel } from './BoxPanel';
import { cropBlob } from './crop';

export function SceneEditor({ id, initialBox }: { id: string; initialBox?: string }) {
  const { data, error } = useScene(id);
  // 편집 중에 서버 데이터가 다시 와도 손에 쥔 내용을 덮어쓰지 않도록 처음 값만 쓴다
  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    if (data && !scene) setScene(data);
  }, [data, scene]);
  if (error && !scene) return <Empty title="사진을 열 수 없습니다" action={<Link href="/scan"><Button icon={ArrowLeft}>사진 목록으로</Button></Link>}>{errorText(error)}</Empty>;
  return scene ? <Editor scene={scene} initialBox={initialBox} /> : <div className="h-[70vh]" />;
}

type Drag =
  | { type: 'pan'; sx: number; sy: number; v: View; moved: boolean }
  | { type: 'draw'; a: { x: number; y: number } }
  | { type: 'move'; id: string; a: { x: number; y: number }; box: Box }
  | { type: 'resize'; id: string; h: Handle; a: { x: number; y: number }; box: Box };
interface Progress {
  provider: string;
  stages: VisionStage[];
  at: number;
  /** 고른 탐지기를 못 써서 기본 탐지기로 바꾼 이유 */
  note?: string;
}

function Editor({ scene, initialBox }: { scene: Scene; initialBox?: string }) {
  const { id, width: W, height: H } = scene;
  const qc = useQueryClient();
  const router = useRouter();
  const refresh = useRefresh();
  const figures = useFigures();
  const { openFigure } = useUi();
  const hist = useHistory<Box[]>(scene.boxes);
  const boxes = hist.value;
  const [title, setTitle] = useState(scene.title);
  const [mode, setMode] = useState<'edit' | 'map'>(scene.boxes.length && !initialBox ? 'map' : 'edit');
  const [selected, setSelected] = useState<string | null>(initialBox && scene.boxes.some((b) => b.id === initialBox) ? initialBox : null);
  const [hover, setHover] = useState<string | null>(null);
  const [draw, setDraw] = useState(false);
  const [space, setSpace] = useState(false);
  /** 끄는 동안의 임시 모양. 손을 떼면 기록에 한 번만 남긴다 */
  const [live, setLive] = useState<Box | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  /** 인쇄된 그림으로 보여 넣지 않은 박스 */
  const [flat, setFlat] = useState<VisionBox[]>([]);
  const [help, setHelp] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [bulk, setBulk] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const drag = useRef<Drag | null>(null);
  /** 끌기를 시작한 손가락(또는 마우스)만 그 끌기를 움직이고 끝낸다 */
  const holder = useRef(-1);
  /** 화면에 닿아 있는 손가락들. 둘이 되면 끌기를 그만두고 확대로 바꾼다 */
  const fingers = useRef(new Map<number, Point>());
  const pinch = useRef<{ ids: [number, number]; from: [Point, Point]; v: View } | null>(null);
  /** 자르고 있는 썸네일 수 */
  const cropping = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const byId = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  const shown = useMemo(() => (live ? [...boxes.filter((b) => b.id !== live.id), live] : boxes), [boxes, live]);
  const cur = shown.find((b) => b.id === selected) ?? null;

  // ───────── 저장
  const { state: saveState, flush, discard, latest } = useAutosave(boxes, useCallback(async (want: Box[]) => {
    await api(`/api/scenes/${id}/boxes`, { method: 'PUT', keepalive: true, json: want });
    void qc.invalidateQueries({ queryKey: ['figures'] });
    void qc.invalidateQueries({ queryKey: ['scenes'] });
  }, [id, qc]), { delay: 500, onError: (e) => toast(`저장하지 못했습니다. ${errorText(e)}`, { tone: 'error' }) });
  useEffect(() => () => abort.current?.abort(), []);
  // 자르는 사이에 바꾼 연결은 미루지 않고 저장한다. 서버가 옛 연결을 보고 다른 피규어의 사진을 바꾸지 않게 한다
  useEffect(() => {
    if (cropping.current) flush().catch(() => {}); // 실패하면 미뤄 둔 저장이 다시 시도하고 알린다
  }, [boxes, flush]);

  // ───────── 화면 맞춤과 확대
  const fitView = useCallback((): View | null => {
    const el = stage.current;
    if (!el) return null;
    const pad = 20;
    const k = Math.min((el.clientWidth - pad * 2) / W, (el.clientHeight - pad * 2) / H);
    return { k, tx: (el.clientWidth - W * k) / 2, ty: (el.clientHeight - H * k) / 2 };
  }, [W, H]);
  const minK = useCallback(() => (fitView()?.k ?? 0.1) * 0.6, [fitView]);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    setView(fitView());
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.clientWidth - w) > 2) setView(fitView());
      w = el.clientWidth;
    });
    ro.observe(el);
    // React의 onWheel은 기본 스크롤을 막지 못해 직접 등록한다
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : 1;
      setView((v) => v && zoomAt(v, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0016)), minK(), 12));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', wheel);
    };
  }, [fitView, minK]);
  const zoomBy = useCallback((f: number) => {
    const el = stage.current;
    if (el) setView((v) => v && zoomAt(v, el.clientWidth / 2, el.clientHeight / 2, f, minK(), 12));
  }, [minK]);

  // ───────── 박스 편집
  const patchBox = useCallback((bid: string, p: Partial<Box>) => hist.set(latest.current.map((b) => (b.id === bid ? { ...b, ...p } : b))), [hist]);
  const removeBox = useCallback((bid: string) => {
    hist.set(latest.current.filter((b) => b.id !== bid));
    setSelected((s) => (s === bid ? null : s));
  }, [hist]);
  const link = useCallback((bid: string, figureId: string | null) => {
    const f = figureId ? byId.get(figureId) : null;
    if (f?.box && f.box.sceneId !== id) toast(`${displayName(f)}의 연결을 다른 사진에서 옮겨 왔습니다`);
    hist.set(latest.current.map((b) => (b.id === bid ? { ...b, figureId, label: f ? displayName(f) : b.label } : figureId && b.figureId === figureId ? { ...b, figureId: null } : b)));
  }, [byId, hist, id]);

  const toStage = (e: { clientX: number; clientY: number }): Point => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toImage = (e: { clientX: number; clientY: number }): Point => {
    const p = toStage(e);
    return { x: (p.x - view!.tx) / view!.k, y: (p.y - view!.ty) / view!.k };
  };
  const cancelDrag = () => {
    drag.current = null;
    setLive(null);
  };
  const onDown = (e: React.PointerEvent) => {
    if (!view || e.button === 2) return;
    if (e.pointerType === 'touch') fingers.current.set(e.pointerId, toStage(e));
    if (fingers.current.size > 1) {
      if (fingers.current.size === 2) {
        const [[i, a], [j, b]] = fingers.current;
        cancelDrag();
        pinch.current = { ids: [i, j], from: [a, b], v: view };
      }
      stage.current!.setPointerCapture(e.pointerId);
      return;
    }
    if (drag.current && holder.current !== e.pointerId) return;
    holder.current = e.pointerId;
    const t = e.target as Element;
    const bid = t.closest('[data-box]')?.getAttribute('data-box');
    const h = t.getAttribute('data-handle') as Handle | null;
    const box = boxes.find((b) => b.id === bid);
    const a = toImage(e);
    if (e.button === 1 || space || mode === 'map' || (!draw && !box)) drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, v: view, moved: false };
    else if (draw) {
      drag.current = { type: 'draw', a };
      setSelected(null);
    } else if (box) {
      setSelected(box.id);
      drag.current = h ? { type: 'resize', id: box.id, h, a, box } : { type: 'move', id: box.id, a, box };
    }
    if (e.button === 1) e.preventDefault();
    stage.current!.setPointerCapture(e.pointerId);
    stage.current!.focus({ preventScroll: true });
  };
  /** 끌기 시작점과 지금 위치로 정해지는 박스 모양 */
  const shapeAt = (d: Exclude<Drag, { type: 'pan' }>, p: { x: number; y: number }): Box => {
    if (d.type === 'draw') return { id: 'live', ...rectFrom(d.a, p, W, H), label: '', source: 'manual', confidence: null, figureId: null, crop: null };
    const r = d.type === 'move' ? moveRect(d.box, p.x - d.a.x, p.y - d.a.y, W, H) : resizeRect(d.box, d.h, p.x - d.a.x, p.y - d.a.y, W, H);
    return { ...d.box, ...r };
  };
  const onMove = (e: React.PointerEvent) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, toStage(e));
    if (pinch.current) {
      const { ids, from, v } = pinch.current;
      return setView(pinchView(v, from, [fingers.current.get(ids[0])!, fingers.current.get(ids[1])!], minK(), 12));
    }
    const d = drag.current;
    if (!d || !view || holder.current !== e.pointerId) return;
    if (d.type === 'pan') {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true;
      if (d.moved) setView({ ...d.v, tx: d.v.tx + e.clientX - d.sx, ty: d.v.ty + e.clientY - d.sy });
      return;
    }
    setLive(shapeAt(d, toImage(e)));
  };
  /** 손가락을 뗐다. 확대하던 손가락이면 확대를 끝내고, 남은 손가락은 다시 댈 때까지 아무것도 끌지 않는다 */
  const lift = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (pinch.current?.ids.includes(e.pointerId)) pinch.current = null;
  };
  const onUp = (e: React.PointerEvent) => {
    lift(e);
    const d = drag.current;
    if (!d || holder.current !== e.pointerId) return;
    drag.current = null;
    if (d.type === 'pan') {
      if (d.moved) return;
      const bid = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest('[data-box]')?.getAttribute('data-box')).find(Boolean);
      if (mode === 'map') {
        const b = boxes.find((x) => x.id === bid);
        if (b?.figureId && byId.has(b.figureId)) openFigure(b.figureId);
        else if (b) {
          setMode('edit');
          setSelected(b.id);
        }
      } else setSelected(null);
      return;
    }
    setLive(null);
    if (!view) return;
    // live는 화면이 다시 그려져야 바뀐다. 빠르게 끌면 한발 늦으므로 손을 뗀 위치로 다시 구한다.
    const l = shapeAt(d, toImage(e));
    const round = { x: Math.round(l.x), y: Math.round(l.y), w: Math.round(l.w), h: Math.round(l.h) };
    if (d.type === 'draw') {
      setDraw(false);
      if (round.w < MIN_BOX || round.h < MIN_BOX) return;
      const nb: Box = { ...l, ...round, id: uid() };
      hist.set([...boxes, nb]);
      setSelected(nb.id);
    } else if (round.x !== d.box.x || round.y !== d.box.y || round.w !== d.box.w || round.h !== d.box.h) patchBox(d.id, round);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target) || dialogOpen()) return;
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      const stop = () => e.preventDefault();
      if (mod && k === 'z') return stop(), e.shiftKey ? hist.redo() : hist.undo();
      if (mod && k === 'y') return stop(), hist.redo();
      if (mod || e.altKey) return;
      if (e.code === 'Space') {
        // 버튼에 포커스가 있을 때의 스페이스는 버튼의 것이다
        if (e.target instanceof HTMLElement && e.target.closest('button,a')) return;
        return stop(), setSpace(true);
      }
      // 한글 자판 상태에서도 단축키가 듣도록 실제 글쇠 위치로 본다
      if (e.code === 'KeyN') return stop(), setMode('edit'), setDraw((v) => !v);
      if (e.code === 'KeyF' || k === '0') return stop(), setView(fitView());
      if (k === '+' || k === '=') return stop(), zoomBy(1.25);
      if (k === '-') return stop(), zoomBy(0.8);
      if (k === 'escape') return cancelDrag(), setDraw(false), setSelected(null);
      if (mode !== 'edit' || !selected) return;
      if (k === 'delete' || k === 'backspace') return stop(), removeBox(selected);
      const step = e.shiftKey ? 10 : 1;
      const dir = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
      const b = latest.current.find((x) => x.id === selected);
      if (dir && b) return stop(), patchBox(selected, moveRect(b, dir[0], dir[1], W, H));
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [hist, selected, mode, removeBox, patchBox, fitView, zoomBy, W, H]);

  // ───────── 자동 탐지
  const addFound = (found: VisionBox[]) => {
    const fresh = mergeDetections(latest.current, found).map(({ x, y, w, h, label, confidence }): Box => ({ x, y, w, h, label, confidence, id: uid(), source: 'auto', figureId: null, crop: null }));
    if (fresh.length) hist.set([...latest.current, ...fresh]);
    return fresh;
  };
  async function detect() {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setMode('edit');
    setFlat([]);
    setProgress({ provider: '', stages: [], at: 0 });
    try {
      const res = await fetch(`/api/scenes/${id}/detect`, { method: 'POST', signal: ac.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? '탐지를 시작하지 못했습니다');
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      let note = '';
      for (;;) {
        const { value, done } = await reader.read();
        buf += value ?? '';
        const lines = buf.split('\n');
        buf = lines.pop()!;
        for (const l of lines.filter(Boolean)) {
          const m = JSON.parse(l);
          if (m.type === 'start') setProgress({ provider: m.provider, stages: m.stages, at: 0, note });
          else if (m.type === 'fallback') note = m.reason;
          else if (m.type === 'stage') setProgress((p) => p && { ...p, at: p.stages.findIndex((s) => s.key === m.key) });
          else if (m.type === 'error') throw new Error(m.message);
          else if (m.type === 'done') {
            const found = (m.boxes as VisionBox[]).filter((b) => !b.printed);
            const fresh = addFound(found);
            setFlat(mergeDetections(latest.current, (m.boxes as VisionBox[]).filter((b) => b.printed)));
            if (note) toast(`${note}. 로컬 탐지기로 대신 찾았습니다`, { key: 'detect-note', tone: 'error' });
            toast(fresh.length ? `박스 ${fresh.length}개를 찾았습니다. 틀린 것은 지우고 빠진 것은 그려 주세요` : found.length ? '이미 그린 박스 말고는 새로 찾은 것이 없습니다' : '피규어를 찾지 못했습니다. N을 눌러 직접 그려 주세요', { key: 'detect', ...(fresh.length ? { action: { label: '되돌리기', run: () => hist.set(latest.current.filter((b) => !fresh.some((f) => f.id === b.id))) } } : {}) });
          }
        }
        if (done) break;
      }
    } catch (e) {
      if (!ac.signal.aborted) toast(errorText(e), { tone: 'error' });
    } finally {
      if (abort.current === ac) setProgress(null);
    }
  }

  // ───────── 크롭 저장
  /** 박스를 지금 자리대로 잘라 저장하고, 대표 사진이 바뀐 피규어의 id를 돌려준다 */
  const saveCrop = useCallback(async (id: string, cutout: boolean): Promise<string | null> => {
    if (!img) throw new Error('사진을 아직 불러오는 중입니다');
    cropping.current++;
    try {
      await flush();
      const box = latest.current.find((b) => b.id === id);
      if (!box) throw new Error('그 사이에 지운 박스입니다');
      const r = await api<{ crop: string; figureId: string | null; note: string }>(`/api/boxes/${id}/crop${cutout ? '?cutout=1' : ''}`, { method: 'PUT', body: await cropBlob(img, box) });
      // 지난 기록에도 적어 둔다. 박스를 지웠다가 되돌릴 때 썸네일도 함께 돌아온다
      const map = (l: Box[]) => l.map((b) => (b.id === id ? { ...b, crop: r.crop } : b));
      hist.sync({ from: latest.current, value: map(latest.current), map });
      if (r.note) toast(`${r.note}. 로컬 방식으로 대신 지웠습니다`, { key: 'cutout-note', tone: 'error' });
      return r.figureId;
    } finally {
      cropping.current--;
    }
  }, [img, flush, hist]);
  async function cropAll() {
    const ids = latest.current.map((b) => b.id);
    const gone = (id: string) => !latest.current.some((b) => b.id === id);
    let ok = 0;
    for (const [i, id] of ids.entries()) {
      if (gone(id)) continue;
      setBulk(`${i + 1}/${ids.length}`);
      try {
        await saveCrop(id, false);
        ok++;
      } catch (e) {
        if (gone(id)) continue; // 자르는 사이에 지운 박스는 건너뛴다
        toast(errorText(e), { tone: 'error' });
        break;
      }
    }
    setBulk('');
    await refresh();
    if (ok) toast(`썸네일 ${ok}개를 저장했습니다`);
  }

  const named = useRef(scene.title);
  const rename = async () => {
    const t = title.trim();
    // 칸을 눌렀다가 그냥 나온 것까지 저장하지 않는다
    if (!t || t === named.current) return setTitle(named.current);
    try {
      await track(api(`/api/scenes/${id}`, { method: 'PATCH', json: { title: t } }));
      named.current = t;
      void qc.invalidateQueries({ queryKey: ['scenes'] });
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    }
  };
  const k = view?.k ?? 1;
  const focus = mode === 'map' ? shown.find((b) => b.id === hover) : undefined;
  const nameOf = (b: Box) => (b.figureId && byId.get(b.figureId) ? displayName(byId.get(b.figureId)!) : b.label);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href="/scan" aria-label="사진 목록으로" title="사진 목록으로" className="grid size-9 place-items-center rounded-ctl text-ink2 hover:bg-sunk"><ArrowLeft size={19} aria-hidden /></Link>
        <input aria-label="사진 제목" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()} className="min-w-0 flex-1 basis-[60%] rounded-ctl bg-transparent px-1.5 py-1 font-display text-[24px] font-semibold tracking-tight hover:bg-sunk focus:bg-panel sm:max-w-[420px] sm:basis-0" />
        <Segmented label="편집 방식" value={mode} onChange={(m) => { setMode(m); setDraw(false); }} options={[{ value: 'edit', label: '편집', icon: PenLine }, { value: 'map', label: '지도로 보기', icon: Eye }]} />
        <p role="status" className={clsx('ml-auto flex items-center gap-1 text-[13.5px]', saveState === 'error' ? 'font-semibold text-red' : 'text-ink2')}>
          {saveState === 'saved' && <Check size={15} aria-hidden />}
          {saveState === 'saved' ? '저장됨' : saveState === 'saving' ? '저장 중' : <button type="button" className="underline underline-offset-4" onClick={() => flush().then(() => toast('저장했습니다')).catch((e) => toast(errorText(e), { tone: 'error' }))}>저장 실패, 다시 시도</button>}
        </p>
        <IconButton label="사진 삭제" icon={Trash2} onClick={() => setConfirmDelete(true)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="overflow-hidden rounded-ctl border border-line2 bg-panel">
          <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
            <Button size="sm" variant="solid" icon={ScanSearch} disabled={!!progress} onClick={detect}>자동 탐지 실행</Button>
            <Button size="sm" variant={draw ? 'line' : 'ghost'} icon={SquareDashed} aria-pressed={draw} className={draw ? 'border-glassmark! bg-glasssoft! text-glass' : ''} onClick={() => { setMode('edit'); setDraw(!draw); }}>새 박스</Button>
            <span className="mx-1 h-5 w-px bg-line" />
            <IconButton label="되돌리기 (Ctrl+Z)" icon={Undo2} disabled={!hist.canUndo} onClick={hist.undo} />
            <IconButton label="다시 하기 (Ctrl+Shift+Z)" icon={Redo2} disabled={!hist.canRedo} onClick={hist.redo} />
            <span className="ml-auto flex items-center">
              <IconButton label="축소 (-)" icon={Minus} onClick={() => zoomBy(0.8)} />
              <span className="num w-12 text-center text-[13px] text-ink2">{Math.round(k * 100)}%</span>
              <IconButton label="확대 (+)" icon={Plus} onClick={() => zoomBy(1.25)} />
              <IconButton label="화면에 맞추기 (F)" icon={Maximize} onClick={() => setView(fitView())} />
              <IconButton label="단축키" icon={Keyboard} onClick={() => setHelp(true)} />
            </span>
          </div>
          {flat.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-ambersoft px-3 py-1.5 text-[13.5px]" role="status">
              <span>포스터나 책의 그림으로 보이는 박스 {flat.length}개를 뺐습니다</span>
              <span className="ml-auto flex gap-1">
                <Button size="sm" onClick={() => { addFound(flat); setFlat([]); }}>그래도 넣기</Button>
                <Button size="sm" variant="ghost" onClick={() => setFlat([])}>닫기</Button>
              </span>
            </div>
          )}
          <div
            ref={stage}
            tabIndex={0}
            role="application"
            aria-label={`${title}. 박스 ${boxes.length}개. N 새 박스, Delete 삭제, 화살표로 이동`}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={(e) => { lift(e); if (holder.current === e.pointerId) cancelDrag(); }}
            className={clsx('relative h-[min(68dvh,760px)] min-h-[380px] wide:h-[max(760px,calc(100dvh-250px))] touch-none select-none overflow-hidden bg-[#20292700] outline-offset-[-3px]', draw && !space ? 'cursor-crosshair' : space ? 'cursor-grab active:cursor-grabbing' : 'cursor-default')}
            style={{ backgroundColor: 'var(--sunk)' }}
          >
            {view && (
              <div className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `translate(${view.tx}px, ${view.ty}px) scale(${k})` }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={setImg} src={`/api/media/${scene.image}`} alt={title} width={W} height={H} draggable={false} className="block max-w-none" />
                <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="absolute inset-0 overflow-visible">
                  {focus && <path d={`M0 0H${W}V${H}H0ZM${focus.x} ${focus.y}v${focus.h}h${focus.w}v${-focus.h}Z`} fill="#0b1210" opacity={0.58} pointerEvents="none" />}
                  {[...shown].sort((a, b) => (a.id === selected ? 1 : b.id === selected ? -1 : b.w * b.h - a.w * a.h)).map((b) => {
                    const on = b.id === selected && mode === 'edit';
                    const linked = !!b.figureId;
                    const name = nameOf(b);
                    const fs = 13 / k;
                    const color = on ? '#ffffff' : linked ? '#4fe0c0' : '#ffc457';
                    return (
                      <g key={b.id} data-box={b.id} onPointerEnter={() => setHover(b.id)} onPointerLeave={() => setHover((h) => (h === b.id ? null : h))} style={{ cursor: mode === 'map' ? 'pointer' : draw || space ? undefined : 'move' }}>
                        <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={on ? 'rgb(255 255 255 / .1)' : hover === b.id && mode === 'edit' ? 'rgb(255 255 255 / .12)' : 'transparent'} stroke={mode === 'map' && hover !== b.id ? 'transparent' : '#0b1210'} strokeOpacity={0.55} strokeWidth={4 / k} />
                        <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke={mode === 'map' && hover !== b.id ? 'transparent' : color} strokeWidth={2 / k} strokeDasharray={linked || on ? undefined : `${7 / k} ${4 / k}`} pointerEvents="none" />
                        {mode === 'edit' && name && b.w * k > 34 && (
                          <g pointerEvents="none">
                            <rect x={b.x - 1 / k} y={b.y - 21 / k} width={(name.length * 12.4 + 12) / k} height={20 / k} fill="#0b1210" opacity={0.8} rx={2 / k} />
                            <text x={b.x + 5 / k} y={b.y - 6.4 / k} fontSize={fs} fontWeight={700} fill={color}>{name}</text>
                          </g>
                        )}
                        {mode === 'map' && (
                          <g pointerEvents="none" transform={`translate(${b.x + b.w / 2} ${b.y + (hover === b.id ? -13 / k : 4 / k)})`}>
                            {hover === b.id ? (
                              <>
                                <rect x={(-(name || '연결 안 됨').length * 7.4 - 12) / k} y={-15 / k} width={((name || '연결 안 됨').length * 14.8 + 24) / k} height={28 / k} rx={4 / k} fill="#0b1210" />
                                <text textAnchor="middle" y={4.6 / k} fontSize={15 / k} fontWeight={700} fill={linked ? '#fff' : '#ffc457'}>{name || '연결 안 됨'}</text>
                              </>
                            ) : (
                              <>
                                <circle r={9 / k} fill="#0b1210" opacity={0.75} />
                                <circle r={5.5 / k} fill={linked ? '#4fe0c0' : '#ffc457'} />
                              </>
                            )}
                          </g>
                        )}
                        {on && !live && HANDLES.map((h) => {
                          const hx = b.x + (h.includes('w') ? 0 : h.includes('e') ? b.w : b.w / 2);
                          const hy = b.y + (h.includes('n') ? 0 : h.includes('s') ? b.h : b.h / 2);
                          if (h.length === 1 && Math.min(b.w, b.h) * k < 44) return null;
                          return (
                            <g key={h} style={{ cursor: `${h}-resize` }}>
                              <rect data-handle={h} x={hx - 11 / k} y={hy - 11 / k} width={22 / k} height={22 / k} fill="transparent" />
                              <rect x={hx - 4.5 / k} y={hy - 4.5 / k} width={9 / k} height={9 / k} fill="#fff" stroke="#0b1210" strokeWidth={1.2 / k} pointerEvents="none" />
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
            {draw && !live && <p className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-ctl bg-btn px-3 py-1.5 text-[13.5px] font-semibold text-btnink">피규어를 감싸도록 끌어 주세요. Esc로 취소</p>}
            {!boxes.length && !progress && !draw && !live && (
              <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-4"><p className="rounded-ctl bg-btn px-4 py-2.5 text-center text-[14px] font-semibold text-btnink">자동 탐지를 실행하거나, N을 눌러 박스를 그려 보세요</p></div>
            )}
            {progress && (
              <div className="absolute inset-0 grid place-items-center bg-[#0b1210]/55" onPointerDown={(e) => e.stopPropagation()}>
                <div className="w-[300px] rounded-lg bg-panel p-5" role="status">
                  <p className="font-display text-[18px] font-semibold">피규어를 찾는 중</p>
                  <p className="text-[13px] text-ink2">{progress.provider || '준비 중'}</p>
                  {progress.note && <p className="mt-2 text-[13px] font-semibold text-amber">{progress.note}. 로컬 탐지기로 바꿨습니다.</p>}
                  <ol className="mt-3 space-y-1.5">
                    {progress.stages.map((s, i) => (
                      <li key={s.key} className={clsx('flex items-center gap-2.5 text-[14.5px]', i > progress.at ? 'text-ink3' : i === progress.at ? 'font-semibold' : 'text-ink2')}>
                        <span className={clsx('grid size-5 place-items-center rounded-full', i < progress.at ? 'bg-glassmark text-white' : i === progress.at ? 'border-2 border-glassmark border-t-transparent motion-safe:animate-spin' : 'border-2 border-line2')}>{i < progress.at && <Check size={12} strokeWidth={3.5} aria-hidden />}</span>
                        {s.label}
                      </li>
                    ))}
                  </ol>
                  <Button size="sm" className="mt-4 w-full" onClick={() => { abort.current?.abort(); setProgress(null); }}>그만두기</Button>
                </div>
              </div>
            )}
          </div>
        </div>
        <BoxPanel key={cur ? 'one' : 'list'} box={cur} boxes={shown} img={img} figures={figures} sceneId={id} hover={hover} onHover={setHover} onSelect={(b) => { setSelected(b); setMode('edit'); }} onPatch={patchBox} onRemove={removeBox} onLink={link} onFlush={flush} onCrop={async (bid, cut) => { const fid = await saveCrop(bid, cut); await refresh(); return fid; }} onCropAll={cropAll} bulk={bulk} />
      </div>
      <Modal open={help} onClose={() => setHelp(false)} title="단축키" width={440}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 p-5 text-[14.5px]">
          {[['N', '새 박스 그리기'], ['Delete', '선택한 박스 삭제'], ['Ctrl/⌘ + Z', '되돌리기'], ['Ctrl/⌘ + Shift + Z', '다시 하기'], ['화살표', '1px 이동, Shift와 함께 10px'], ['휠', '마우스 위치를 중심으로 확대·축소'], ['두 손가락', '벌리거나 모아서 확대·축소'], ['스페이스 + 끌기', '사진 옮기기 (빈 곳을 끌어도 됩니다)'], ['F 또는 0', '화면에 맞추기'], ['Esc', '선택·그리기 취소']].map(([a, b]) => (
            <div key={a} className="contents"><dt><kbd className="rounded-[3px] bg-sunk px-2 py-1 font-sans text-[13px] font-semibold">{a}</kbd></dt><dd>{b}</dd></div>
          ))}
        </dl>
      </Modal>
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="사진 삭제" width={440} footer={<><Button onClick={() => setConfirmDelete(false)}>그대로 두기</Button><Button variant="danger" icon={Trash2} onClick={async () => {
        try {
          discard();
          await api(`/api/scenes/${id}`, { method: 'DELETE' });
          await refresh();
          toast('사진을 삭제했습니다');
          router.push('/scan');
        } catch (e) {
          toast(errorText(e), { tone: 'error' });
        }
      }}>사진 삭제</Button></>}>
        <p className="p-5">{`"${title}"`}과 박스 {boxes.length}개를 삭제합니다. 되돌릴 수 없습니다. 연결된 피규어와 저장한 썸네일은 그대로 남습니다.</p>
      </Modal>
    </div>
  );
}
