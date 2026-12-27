'use client';
import { clsx } from 'clsx';
import { ArrowDown, ArrowUp, Maximize2, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, errorText } from '@/client/api';
import { flushSaves } from '@/client/autosave';
import { useDeleteFigures, usePatchFigure, useRefresh } from '@/client/data';
import { toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { displayName, NO_SELECTION, SELECTIONS, STATUS_LABEL, STATUSES, won, type FigureView, type Placement, type Status } from '@/lib/domain';
import type { Heap } from '@/lib/goods';
import { parseMoney } from '@/lib/io';
import { toggleSort, type Facet, type Sort, type SortKey } from '@/lib/query';
import { josa } from '@/lib/text';
import { figureFields } from '@/lib/validate';
import { Cover } from '../Cover';
import { FigureArt } from '../FigureArt';
import { Button, Checkbox, IconButton, SelectionMark, Stars, StatusBadge } from '../ui';

type EditKey = 'selection' | 'subtype' | 'quantity' | 'character' | 'name' | 'series' | 'manufacturer' | 'scale' | 'status' | 'price' | 'estimate' | 'purchaseDate' | 'shop' | 'hasBox' | 'rating' | 'height';
interface Col {
  key: EditKey;
  label: string;
  type: 'text' | 'money' | 'cm' | 'date' | 'status' | 'box' | 'rating' | 'count' | 'selection';
  w: number;
  list?: Facet;
}
const COLS: Col[] = [
  { key: 'character', label: '캐릭터', type: 'text', w: 104 },
  { key: 'name', label: '제품명', type: 'text', w: 224 },
  { key: 'series', label: '작품', type: 'text', w: 160, list: 'series' },
  { key: 'manufacturer', label: '제조사', type: 'text', w: 122, list: 'manufacturer' },
  { key: 'scale', label: '스케일', type: 'text', w: 88, list: 'scale' },
  { key: 'status', label: '상태', type: 'status', w: 104 },
  { key: 'selection', label: '필요 여부', type: 'selection', w: 92 },
  { key: 'price', label: '구매가', type: 'money', w: 106 },
  { key: 'estimate', label: '추정가', type: 'money', w: 106 },
  { key: 'purchaseDate', label: '구매일', type: 'date', w: 122 },
  { key: 'shop', label: '구매처', type: 'text', w: 124, list: 'shop' },
  { key: 'height', label: '높이', type: 'cm', w: 78 },
  { key: 'hasBox', label: '박스', type: 'box', w: 74 },
  { key: 'rating', label: '평점', type: 'rating', w: 100 },
];
const GOODS_COLS: Col[] = [
  { key: 'name', label: '이름', type: 'text', w: 216 },
  { key: 'character', label: '캐릭터', type: 'text', w: 112 },
  { key: 'series', label: '작품', type: 'text', w: 196, list: 'series' },
  { key: 'subtype', label: '종류', type: 'text', w: 142, list: 'subtype' },
  { key: 'quantity', label: '수량', type: 'count', w: 74 },
  { key: 'price', label: '구매가', type: 'money', w: 106 },
  { key: 'selection', label: '필요 여부', type: 'selection', w: 92 },
  { key: 'status', label: '상태', type: 'status', w: 104 },
  { key: 'purchaseDate', label: '구매일', type: 'date', w: 122 },
  { key: 'shop', label: '구매처', type: 'text', w: 124, list: 'shop' },
];
const RIGHT = new Set(['money', 'cm', 'count']);
/** 왼쪽에 붙어 있는 칸들. 굿즈는 이름이 길어서 좁은 화면에서는 이름 칸을 붙이지 않는다 */
const STICKY = {
  figure: {
    head: '[&>th:nth-child(-n+3)]:z-20! [&>th:nth-child(3)]:left-[96px]',
    row: '[&>td:nth-child(-n+3)]:sticky [&>td:nth-child(-n+3)]:z-[5] [&>td:nth-child(3)]:left-[96px]',
  },
  goods: {
    head: '[&>th:nth-child(-n+2)]:z-20! sm:[&>th:nth-child(3)]:z-20! sm:[&>th:nth-child(3)]:left-[96px]',
    row: '[&>td:nth-child(-n+2)]:sticky [&>td:nth-child(-n+2)]:z-[5] sm:[&>td:nth-child(3)]:sticky sm:[&>td:nth-child(3)]:z-[5] sm:[&>td:nth-child(3)]:left-[96px]',
  },
};

/** kinds를 주면 종류가 바뀌는 곳마다 그 종류의 합을 적은 줄을 세운다. list는 이미 종류끼리 모여 있어야 한다 */
export function FigureTable({ list, all, sorts, onSort, options, tone, goods = false, kinds }: { list: FigureView[]; all: FigureView[]; sorts: Sort[]; onSort: (s: Sort[]) => void; options: Record<Facet, [string, number][]>; tone: (series: string) => number; goods?: boolean; kinds?: Map<string, Heap> }) {
  const cols = goods ? GOODS_COLS : COLS;
  const sticky = STICKY[goods ? 'goods' : 'figure'];
  const { openFigure } = useUi();
  const patch = usePatchFigure();
  const refresh = useRefresh();
  const remove = useDeleteFigures();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<{ id: string; key: EditKey } | null>(null);
  /** 마지막으로 누른 행. 거르거나 정렬하면 행 번호가 바뀌므로 피규어로 기억한다 */
  const last = useRef('');
  const chosen = all.filter((f) => picked.has(f.id)).map((f) => f.id);

  const toggle = (i: number, on: boolean, range: boolean) => {
    const next = new Set(picked);
    const at = range ? list.findIndex((f) => f.id === last.current) : -1;
    const [from, to] = at < 0 ? [i, i] : [Math.min(at, i), Math.max(at, i)];
    for (let k = from; k <= to; k++) {
      if (on) next.add(list[k].id);
      else next.delete(list[k].id);
    }
    last.current = list[i].id;
    setPicked(next);
  };
  const save = (f: FigureView, key: EditKey, v: unknown) => {
    if (v === f[key]) return true;
    const r = figureFields.shape[key].safeParse(v);
    if (!r.success) {
      toast(r.error.issues[0].message, { tone: 'error' });
      return false;
    }
    patch.mutate({ id: f.id, patch: { [key]: r.data } });
    return true;
  };
  const move = (row: number, col: number) => {
    const c = col < 0 ? cols.length - 1 : col >= cols.length ? 0 : col;
    const r = col < 0 ? row - 1 : col >= cols.length ? row + 1 : row;
    setEdit(list[r] ? { id: list[r].id, key: cols[c].key } : null);
  };
  const bulkStatus = async (status: Status) => {
    const before = all.filter((f) => picked.has(f.id)).map((f) => ({ id: f.id, status: f.status }));
    try {
      const { lifted } = await api<{ lifted: Placement[] }>('/api/figures/bulk', { method: 'POST', json: { ids: chosen, patch: { status } } });
      await refresh();
      toast(`${chosen.length}개를 ${josa(STATUS_LABEL[status], '으로/로')} 바꿨습니다`, {
        action: { label: '되돌리기', run: async () => {
          await flushSaves();
          for (const s of STATUSES) {
            const ids = before.filter((b) => b.status === s).map((b) => b.id);
            // 보유가 아니게 되면서 선반에서 내려온 것은 있던 자리로 돌려놓는다
            if (ids.length) await api('/api/figures/bulk', { method: 'POST', json: { ids, patch: { status: s }, ...(s === 'owned' && lifted.length ? { back: lifted } : {}) } }).catch((e) => toast(errorText(e), { tone: 'error' }));
          }
          await refresh();
        } },
      });
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    }
  };

  const bulkSelection = async (selection: string) => {
    const before = Map.groupBy(all.filter((f) => picked.has(f.id)), (f) => f.selection);
    const put = (ids: string[], v: string) => api('/api/figures/bulk', { method: 'POST', json: { ids, patch: { selection: v } } });
    try {
      await put(chosen, selection);
      await refresh();
      toast(`${chosen.length}개를 ${josa(selection || NO_SELECTION, '으로/로')} 바꿨습니다`, {
        action: { label: '되돌리기', run: async () => {
          await flushSaves();
          for (const [v, items] of before) await put(items.map((f) => f.id), v).catch((e) => toast(errorText(e), { tone: 'error' }));
          await refresh();
        } },
      });
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    }
  };

  return (
    <div>
      <div className="mb-2 flex min-h-10 flex-wrap items-center gap-2 text-[14px]">
        {chosen.length ? (
          <>
            <b className="num">{chosen.length}개 선택</b>
            <select aria-label={`선택한 ${goods ? '굿즈' : '피규어'}의 상태 바꾸기`} className="field w-auto! min-h-8!" value="" onChange={(e) => e.target.value && void bulkStatus(e.target.value as Status)}>
              <option value="">상태 바꾸기</option>
              {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            <select aria-label={`선택한 ${goods ? '굿즈' : '피규어'}의 필요 여부 바꾸기`} className="field w-auto! min-h-8!" value="" onChange={(e) => e.target.value && void bulkSelection(e.target.value === '-' ? '' : e.target.value)}>
              <option value="">필요 여부 바꾸기</option>
              {SELECTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              <option value="-">{NO_SELECTION}</option>
            </select>
            <Button size="sm" variant="danger" icon={Trash2} onClick={async () => { if (await remove(chosen)) setPicked(new Set()); }}>삭제</Button>
            <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>선택 해제</Button>
          </>
        ) : (
          <p className="text-ink2">칸을 누르면 바로 고칠 수 있습니다. 머리글을 누르면 정렬되고, Shift를 누른 채 누르면 기준이 더해집니다.</p>
        )}
      </div>
      <div className="-mx-4 max-h-[calc(100dvh-130px)] overflow-auto border-y border-line bg-raise lg:mx-0 lg:border-x">
        <table className="w-full border-separate border-spacing-0 text-[14px]" style={{ tableLayout: 'fixed', minWidth: cols.reduce((n, c) => n + c.w, 140) }}>
          <colgroup><col style={{ width: 44 }} /><col style={{ width: 52 }} />{cols.map((c) => <col key={c.key} style={{ width: c.w }} />)}<col style={{ width: 44 }} /></colgroup>
          <thead>
            <tr className={clsx(sticky.head, '[&>th]:sticky [&>th]:top-0 [&>th]:z-10 [&>th:nth-child(1)]:left-0 [&>th:nth-child(2)]:left-[44px] [&>th:nth-child(3)]:border-r [&>th]:border-b [&>th]:border-line2 [&>th]:bg-raise')}>
              <th className="pl-3 text-left"><Checkbox hideLabel label="모두 선택" checked={chosen.length === all.length && all.length > 0} indeterminate={chosen.length > 0} onChange={(v) => setPicked(v ? new Set(all.map((f) => f.id)) : new Set())} /></th>
              <th><span className="sr-only">사진</span></th>
              {cols.map((c) => {
                const i = sorts.findIndex((s) => s.key === c.key);
                const s = sorts[i];
                return (
                  <th key={c.key} scope="col" aria-sort={s ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="p-0">
                    <button type="button" onClick={(e) => onSort(toggleSort(sorts, c.key as SortKey, e.shiftKey))} className={clsx('flex h-11 w-full items-center gap-1 px-2.5 text-[13px] font-semibold hover:bg-sunk', RIGHT.has(c.type) && 'justify-end', s ? 'text-accent' : 'text-ink2')}>
                      {c.label}
                      {s && (s.dir === 'asc' ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />)}
                      {s && sorts.length > 1 && <span className="num text-[11px]">{i + 1}</span>}
                    </button>
                  </th>
                );
              })}
              <th><span className="sr-only">열기</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((f, ri) => (
              <Fragment key={f.id}>
              {kinds && (ri === 0 || list[ri - 1].subtype !== f.subtype) && (
                <tr>
                  <th scope="rowgroup" colSpan={cols.length + 3} className="border-b border-line2 bg-sunk p-0 text-left">
                    <span className="num sticky left-0 inline-flex items-baseline gap-3 px-3 py-2"><b className="text-[15px]">{f.subtype || '종류 미입력'}</b><span className="text-[13px] font-normal text-ink2">{kindText(kinds.get(f.subtype))}</span></span>
                  </th>
                </tr>
              )}
              <tr className={clsx('group', sticky.row, '[&>td:nth-child(1)]:left-0 [&>td:nth-child(2)]:left-[44px] [&>td:nth-child(3)]:border-r [&>td]:border-b [&>td]:border-line', picked.has(f.id) ? '[&>td]:bg-marksoft' : '[&>td]:bg-raise hover:[&>td]:bg-sunk')}>
                <td className="pl-3">
                  <Checkbox hideLabel label={`${displayName(f)} 선택`} checked={picked.has(f.id)} onChange={(v) => toggle(ri, v, (window.event as MouseEvent | undefined)?.shiftKey ?? false)} />
                </td>
                <td className="h-12">{goods ? <span className="mx-auto block w-9"><Cover figure={{ ...f, status: undefined }} tone={tone(f.series)} title={false} /></span> : <FigureArt figure={f} shadow={false} className="mx-auto h-10 w-9" />}</td>
                {cols.map((c, ci) => (
                  <Cell key={c.key} col={c} strong={ci === 0} figure={f} editing={edit?.id === f.id && edit.key === c.key} onStart={() => setEdit({ id: f.id, key: c.key })} onSave={(v) => save(f, c.key, v)} onStop={() => setEdit((e) => (e?.id === f.id && e.key === c.key ? null : e))} onMove={(d) => move(ri, ci + d)} options={c.list ? options[c.list].map(([v]) => v).filter(Boolean) : undefined} />
                ))}
                <td><IconButton label={`${displayName(f)} 열기`} icon={Maximize2} onClick={() => openFigure(f.id)} /></td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const kindText = (h?: Heap) => h && `${h.quantity === h.rows ? '' : `${h.rows}줄에 `}${h.quantity}개, ${won(h.price)}`;

function show(f: FigureView, c: Col): ReactNode {
  const v = f[c.key];
  if (c.type === 'status') return <StatusBadge status={f.status} />;
  if (c.type === 'selection' && f.selection) return <SelectionMark value={f.selection} />;
  if (c.type === 'rating') return f.rating ? <Stars value={f.rating} /> : <Dash />;
  if (c.type === 'box') return f.hasBox == null ? <Dash /> : f.hasBox ? '있음' : '없음';
  if (v == null || v === '') return <Dash />;
  if (c.type === 'money') return won(v as number);
  if (c.type === 'cm') return `${v}cm`;
  if (c.type === 'count') return `${v}개`;
  return String(v);
}
const Dash = () => <span className="text-ink3">—</span>;

function Cell({ col, strong, figure, editing, onStart, onSave, onStop, onMove, options }: { col: Col; strong: boolean; figure: FigureView; editing: boolean; onStart: () => void; onSave: (v: unknown) => boolean; onStop: () => void; onMove: (d: number) => void; options?: string[] }) {
  const right = RIGHT.has(col.type);
  if (!editing)
    return (
      <td className="p-0">
        <button type="button" onClick={onStart} aria-label={`${col.label} 고치기`} className={clsx('block h-12 w-full cursor-text truncate px-2.5 hover:shadow-[inset_0_0_0_1px_var(--line2)]', right ? 'num text-right' : 'text-left', strong && 'font-semibold')}>
          {show(figure, col)}
        </button>
      </td>
    );
  return <td className="p-0"><Editor col={col} figure={figure} right={right} onSave={onSave} onStop={onStop} onMove={onMove} options={options} /></td>;
}

function Editor({ col, figure, right, onSave, onStop, onMove, options }: { col: Col; figure: FigureView; right: boolean; onSave: (v: unknown) => boolean; onStop: () => void; onMove: (d: number) => void; options?: string[] }) {
  const v = figure[col.key];
  const [draft, setDraft] = useState(v == null ? '' : String(v));
  const done = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    (input.current ?? select.current)?.focus();
    if (input.current?.type === 'text') input.current.select();
  }, []);
  const parse = (s: string): unknown => {
    if (col.type === 'money') return parseMoney(s) ?? (s.trim() ? NaN : null);
    if (col.type === 'cm') return s.trim() ? Number(s.replace(',', '.')) : null;
    if (col.type === 'count') return s.trim() ? Number(s.replace(/[,개\s]/g, '')) : 1;
    if (col.type === 'date') return s || null;
    if (col.type === 'box') return s === '' ? null : s === 'true';
    if (col.type === 'rating') return s ? Number(s) : null;
    return s.trim();
  };
  const commit = (s = draft) => {
    if (done.current) return true;
    if (!onSave(parse(s))) return false;
    done.current = true;
    return true;
  };
  const common = {
    'aria-label': col.label,
    className: clsx('h-12 w-full bg-raise px-2.5 outline-2 -outline-offset-2 outline-mark', right && 'num text-right'),
    onBlur: () => {
      // 잘못된 값으로 벗어나면 원래 값으로 돌린다
      commit();
      onStop();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') {
        done.current = true;
        onStop();
      } else if (e.key === 'Enter') {
        if (commit()) onStop();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        if (commit()) onMove(e.shiftKey ? -1 : 1);
      }
    },
  };
  // 가져온 목록에 다른 말이 적혀 있으면 그것도 고를 수 있게 둔다
  const choices = col.type === 'status' ? STATUSES.map((s) => [s, STATUS_LABEL[s]]) : col.type === 'selection' ? [['', NO_SELECTION], ...[...new Set([...SELECTIONS, figure.selection])].filter(Boolean).map((s) => [s, s])] : col.type === 'box' ? [['', '모름'], ['true', '있음'], ['false', '없음']] : col.type === 'rating' ? [['', '없음'], ...[5, 4, 3, 2, 1].map((n) => [String(n), `${n}점`])] : null;
  if (choices)
    return (
      <select ref={select} {...common} value={draft} onChange={(e) => { setDraft(e.target.value); if (commit(e.target.value)) onStop(); }}>
        {choices.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    );
  return (
    <>
      <input ref={input} {...common} type={col.type === 'date' ? 'date' : 'text'} inputMode={right ? 'decimal' : undefined} value={draft} onChange={(e) => setDraft(e.target.value)} list={options ? `dl-${col.key}` : undefined} />
      {options && <datalist id={`dl-${col.key}`}>{options.map((o) => <option key={o} value={o} />)}</datalist>}
    </>
  );
}
