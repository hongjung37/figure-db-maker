'use client';
import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ImagePlus, MapPin, Plus, ScanSearch, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { api, errorText } from '@/client/api';
import { useCabinets, useDeleteFigures, useFigures, useRefresh, useScenes, useTones } from '@/client/data';
import { toast } from '@/client/toast';
import { useUi, type NewPreset } from '@/client/ui-state';
import { CATEGORIES, CATEGORY_LABEL, displayName, isGoods, NO_SELECTION, PAYMENT_KINDS, PAYMENT_LABEL, SCALE_PRESETS, SELECTIONS, STATUS_LABEL, STATUSES, todayISO, won, type Category, type FigureView, type PaymentKind, type Status } from '@/lib/domain';
import { compareFigures } from '@/lib/duplicates';
import { GOODS_KINDS } from '@/lib/goods';
import { parseMoney } from '@/lib/io';
import { autoPurchase } from '@/lib/purchase';
import { figureCreate } from '@/lib/validate';
import type { ProductHit } from '@/providers/types';
import { Cover } from './Cover';
import { FigureArt } from './FigureArt';
import { Button, Empty, Field, IconButton, Modal, Segmented, Stars } from './ui';

export function FigureSheet() {
  const { sheet, closeSheet } = useUi();
  const figures = useFigures();
  if (!sheet) return null;
  if (sheet.mode === 'new') return <Editor key={sheet.key} preset={sheet.preset} />;
  const f = figures.find((x) => x.id === sheet.id);
  if (!f) return <Modal open onClose={closeSheet} title="피규어" kind="sheet"><Empty title="이미 삭제된 피규어입니다" /></Modal>;
  return <Editor key={f.id} figure={f} />;
}

interface PayDraft {
  key: number;
  kind: PaymentKind;
  amount: string;
  dueDate: string;
  paidDate: string;
}
let payKey = 0;

const TEXT = ['name', 'character', 'series', 'manufacturer', 'subtype', 'scale', 'genre', 'shop', 'note', 'refUrl', 'location', 'selection'] as const;
const NUMS = ['height', 'width', 'depth'] as const;
const MONEY = ['price', 'estimate', 'soldPrice'] as const;
const DATES = ['purchaseDate', 'releaseDate', 'soldDate'] as const;
type Draft = Record<(typeof TEXT)[number] | (typeof NUMS)[number] | (typeof MONEY)[number] | (typeof DATES)[number] | 'quantity', string> & { status: Status; category: Category; hasBox: boolean | null; rating: number | null; art: string | null };

function toDraft(f?: Partial<FigureView>): Draft {
  const s = (v: unknown) => (v == null ? '' : String(v));
  const m = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('ko-KR'));
  const d = {} as Draft;
  for (const k of [...TEXT, ...NUMS, ...DATES]) d[k] = s(f?.[k]);
  for (const k of MONEY) d[k] = m(f?.[k]);
  return { ...d, quantity: s(f?.quantity ?? 1), status: f?.status ?? 'owned', category: f?.category ?? 'scale', hasBox: f?.hasBox ?? null, rating: f?.rating ?? null, art: f?.art ?? null };
}

/** 문자열 입력을 저장 형식으로. 숫자가 아니면 NaN을 남겨 검증에서 걸리게 한다. */
function fromDraft(d: Draft) {
  const out: Record<string, unknown> = { status: d.status, category: d.category, hasBox: d.hasBox, rating: d.rating };
  // 비워 두면 1개로 본다
  out.quantity = d.quantity.trim() ? Number(d.quantity) : 1;
  for (const k of TEXT) out[k] = d[k].trim();
  for (const k of NUMS) out[k] = d[k].trim() ? Number(d[k].replace(',', '.')) : null;
  for (const k of MONEY) {
    const v = parseMoney(d[k]);
    out[k] = v === undefined ? NaN : v;
  }
  for (const k of DATES) out[k] = d[k] || null;
  if (!out.name) out.name = out.character;
  return out;
}

const commas = (v: string) => {
  const n = v.replace(/[^\d만.]/g, '');
  return /^\d+$/.test(n) ? Number(n).toLocaleString('ko-KR') : n;
};

function Editor({ figure, preset }: { figure?: FigureView; preset?: NewPreset }) {
  const { closeSheet, openFigure } = useUi();
  const all = useFigures();
  const cabinets = useCabinets();
  const scenes = useScenes();
  const refresh = useRefresh();
  const remove = useDeleteFigures();
  const [d, setD] = useState<Draft>(() => toDraft(figure ?? preset?.values));
  // 구매가와 구매일로 저절로 만든 건은 보여 주지 않는다. 직접 적은 것은 모두 보여 줘야 저장할 때 빠지지 않는다
  const [written] = useState(() => (figure?.payments ?? []).filter((p) => p !== autoPurchase(figure!, figure!.payments)));
  const [pays, setPays] = useState<PayDraft[]>(() => written.map((p) => ({ key: ++payKey, kind: p.kind, amount: p.amount.toLocaleString('ko-KR'), dueDate: p.dueDate ?? '', paidDate: p.paidDate ?? '' })));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ blob: File; url: string } | null>(null);
  /** 쓰던 내용을 버릴지 묻는 중. go는 버리면 갈 곳 */
  const [asking, setAsking] = useState<{ go?: string } | null>(null);
  const goods = isGoods(d);
  const router = useRouter();
  const usePhoto = async (url: string) => setFile({ blob: new File([await (await fetch(url)).blob()], 'product.webp', { type: 'image/webp' }), url });
  const initial = useRef(JSON.stringify([d, pays.map(({ key: _k, ...p }) => p)]));
  const dirty = JSON.stringify([d, pays.map(({ key: _k, ...p }) => p)]) !== initial.current || !!file;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((p) => ({ ...p, [k]: v }));
    setErrors(({ [k]: _drop, ...rest }) => rest);
  };
  const close = () => (dirty && !busy ? setAsking({}) : closeSheet());
  const follow = (go: string) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return; // 새 탭으로 열면 이 화면은 그대로다
    if (!dirty || busy) return closeSheet();
    e.preventDefault();
    setAsking({ go });
  };

  const dups = useMemo(() => {
    const me = { id: figure?.id ?? '', name: d.name || d.character, character: d.character, series: d.series, manufacturer: d.manufacturer, scale: d.scale, category: d.category, subtype: d.subtype, status: d.status };
    if (!me.name) return [];
    return all.filter((f) => f.id !== figure?.id && f.status !== 'sold' && compareFigures(me, f));
  }, [all, d, figure?.id]);
  const options = useMemo(() => {
    const uniq = (k: 'series' | 'manufacturer' | 'shop' | 'genre') => [...new Set(all.map((f) => f[k]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    const kinds = [...new Set([...GOODS_KINDS, ...all.filter(isGoods).map((f) => f.subtype).filter(Boolean)])];
    return { kinds, series: uniq('series'), manufacturer: uniq('manufacturer'), shop: uniq('shop'), genre: uniq('genre') };
  }, [all]);

  async function save() {
    const values = fromDraft(d);
    const payments = pays.map((p) => ({ kind: p.kind, amount: parseMoney(p.amount) ?? NaN, dueDate: p.dueDate || null, paidDate: p.paidDate || null }));
    const r = figureCreate.safeParse({ ...values, payments });
    if (!r.success) {
      const next: Record<string, string> = {};
      for (const i of r.error.issues) next[i.path[0] === 'payments' ? `pay-${String(i.path[1])}` : String(i.path[0])] ??= i.message;
      setErrors(next);
      toast('빨간색으로 표시된 칸을 확인해 주세요', { tone: 'error' });
      requestAnimationFrame(() => document.querySelector<HTMLElement>('dialog [aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    try {
      let saved: FigureView;
      // 직접 적은 내역이 없었고 지금도 없으면 보내지 않고, 서버가 구매가와 구매일로 맞추게 둔다
      const body = { ...values, ...(pays.length || written.length ? { payments } : {}) };
      if (figure) saved = await api<FigureView>(`/api/figures/${figure.id}`, { method: 'PATCH', json: body });
      else saved = await api<FigureView>('/api/figures', { method: 'POST', json: { ...body, art: d.art, boxId: preset?.boxId } });
      if (file) {
        try {
          saved = await api<FigureView>(`/api/figures/${saved.id}/image`, { method: 'PUT', body: file.blob });
        } catch (e) {
          await refresh();
          toast(`정보는 저장했지만 사진은 올리지 못했습니다. ${errorText(e)}`, { tone: 'error' });
          setBusy(false);
          setFile(null);
          // 피규어는 만들어졌고 박스도 연결됐다. 사진 편집기에 알리지 않으면 다음 저장이 그 연결을 지운다
          preset?.onCreated?.(saved);
          return openFigure(saved.id);
        }
      }
      await refresh();
      preset?.onCreated?.(saved);
      toast(figure ? '저장했습니다' : `${displayName(saved)} 추가됨`);
      closeSheet();
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
      setBusy(false);
    }
  }

  const cab = figure?.placement && cabinets.find((c) => c.id === figure.placement!.cabinetId);
  const tierNo = cab ? cab.tiers.findIndex((t) => t.id === figure!.placement!.tierId) + 1 : 0;
  const scene = figure?.box && scenes.find((s) => s.id === figure.box!.sceneId);
  const toCab = cab ? `/planner?cabinet=${cab.id}&figure=${figure!.id}` : '';
  const toScene = scene ? `/scan/${scene.id}?box=${figure!.box!.id}` : '';
  const text = (k: (typeof TEXT)[number], label: string, extra: { list?: string[]; placeholder?: string; className?: string } = {}) => (
    <Field label={label} error={errors[k]} className={extra.className}>
      {(p) => (
        <>
          <input {...p} className="field" value={d[k]} placeholder={extra.placeholder} onChange={(e) => set(k, e.target.value)} list={extra.list ? `${p.id}-l` : undefined} autoComplete="off" />
          {extra.list && <datalist id={`${p.id}-l`}>{extra.list.map((o) => <option key={o} value={o} />)}</datalist>}
        </>
      )}
    </Field>
  );
  const money = (k: (typeof MONEY)[number], label: string) => (
    <Field label={label} error={errors[k]}>
      {(p) => <input {...p} inputMode="numeric" className="field num" value={d[k]} placeholder="원" onChange={(e) => set(k, commas(e.target.value))} />}
    </Field>
  );
  const date = (k: (typeof DATES)[number], label: string) => (
    <Field label={label} error={errors[k]}>{(p) => <input {...p} type="date" className="field num" value={d[k]} max="2100-12-31" onChange={(e) => set(k, e.target.value)} />}</Field>
  );

  return (
    <Modal
      open
      onClose={close}
      kind="sheet"
      width={620}
      title={figure ? displayName(figure) : goods ? '굿즈 추가' : '피규어 추가'}
      footer={
        asking ? (
          <>
            <span className="mr-auto text-[14px] font-semibold">저장하지 않은 내용이 있습니다</span>
            <Button onClick={() => setAsking(null)}>계속 쓰기</Button>
            <Button variant="danger" onClick={() => { closeSheet(); if (asking.go) router.push(asking.go); }}>{asking.go ? '버리고 이동' : '버리고 닫기'}</Button>
          </>
        ) : (
          <>
            {figure && (
              <Button variant="ghost" icon={Trash2} className="mr-auto" onClick={async () => { if (await remove([figure.id])) closeSheet(); }}>
                삭제
              </Button>
            )}
            <Button onClick={close}>닫기</Button>
            <Button variant="solid" disabled={busy || (!!figure && !dirty)} onClick={save}>
              {busy ? '저장 중' : figure ? '저장' : '추가'}
            </Button>
          </>
        )
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save();
        }}
        className="space-y-7 px-5 py-5"
      >
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        {!figure && !goods && (
          <ProductSearch
            initial={preset?.values?.character ?? ''}
            onPick={(h) => {
              setD((p) => ({ ...p, name: h.name, character: h.character, series: h.series, manufacturer: h.manufacturer, category: h.category as Category, scale: h.scale, genre: h.genre, height: h.height?.toString() ?? '', width: h.width?.toString() ?? '', depth: h.depth?.toString() ?? '', price: h.price?.toLocaleString('ko-KR') ?? '', art: h.art }));
              setErrors({});
            }}
          />
        )}
        <Segmented label="상태" value={d.status} onChange={(v) => set('status', v)} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
        <div className="flex gap-5">
          <div className="shrink-0">
            <ImagePick figure={{ ...(figure ?? { image: null, imageW: null, imageH: null }), art: figure?.art ?? d.art, category: d.category, name: d.name, character: d.character, series: d.series }} preview={file?.url} onFile={(blob) => setFile({ blob, url: URL.createObjectURL(blob) })} />
            {(file || figure?.image) && (
              <button type="button" className="mt-1.5 w-full text-[13px] font-semibold text-ink2 underline underline-offset-4 hover:text-ink" onClick={async () => {
                if (file) return setFile(null);
                try {
                  await api(`/api/figures/${figure!.id}/image`, { method: 'DELETE' });
                  await refresh();
                } catch (e) {
                  toast(errorText(e), { tone: 'error' });
                }
              }}>{file ? '고른 사진 취소' : figure?.art ? '원래 그림으로' : '사진 빼기'}</button>
            )}
            {!file && preset?.photo && (
              <button type="button" className="mt-1.5 flex w-[168px] items-center gap-2 rounded-ctl border border-line2 p-1.5 text-left text-[13px] font-semibold hover:border-ink3" onClick={() => void usePhoto(preset.photo!)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preset.photo} alt="" className="h-11 w-9 object-contain" />
                찾은 제품 사진 쓰기
              </button>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            {!goods && text('character', '캐릭터')}
            {text('name', goods ? '이름' : '제품명', { placeholder: '비우면 캐릭터 이름' })}
            {goods && text('character', '캐릭터')}
          </div>
        </div>
        {dups.length > 0 && (
          <div className="flex gap-3 rounded-ctl bg-ambersoft px-4 py-3" role="status">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber" aria-hidden />
            <div>
              <p className="font-semibold">이미 있는 제품일 수 있습니다</p>
              <ul className="mt-1 space-y-0.5 text-[14px]">
                {dups.slice(0, 3).map((f) => (
                  <li key={f.id}>
                    {f.name} ({STATUS_LABEL[f.status]}{f.purchaseDate ? `, ${Number(f.purchaseDate.slice(0, 4))}년 ${Number(f.purchaseDate.slice(5, 7))}월 구매` : ''})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <Group title="제품 정보">
          {text('series', '작품', { list: options.series })}
          {text('manufacturer', '제조사', { list: options.manufacturer })}
          <Field label="분류">{(p) => <select {...p} className="field" value={d.category} onChange={(e) => set('category', e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select>}</Field>
          {goods ? text('subtype', '종류', { list: options.kinds, placeholder: '키링' }) : text('scale', '스케일', { list: SCALE_PRESETS, placeholder: '1/7' })}
          {date('releaseDate', '발매일')}
          {text('genre', '장르', { list: options.genre })}
        </Group>
        <Group title="크기" cols={3}>
          {NUMS.map((k) => (
            <Field key={k} label={{ height: '높이 (cm)', width: '폭 (cm)', depth: '깊이 (cm)' }[k]} error={errors[k]}>
              {(p) => <input {...p} inputMode="decimal" className="field num" value={d[k]} onChange={(e) => set(k, e.target.value)} />}
            </Field>
          ))}
        </Group>
        <Group title="구매">
          {(goods || d.quantity !== '1') && (
            <Field label="수량" error={errors.quantity} hint="여러 개를 한 줄에 적으면 구매가는 모두 합친 값입니다" className="col-span-2">
              {(p) => <input {...p} inputMode="numeric" className="field num" value={d.quantity} onChange={(e) => set('quantity', e.target.value.replace(/\D/g, ''))} />}
            </Field>
          )}
          {money('price', '구매가')}
          {money('estimate', '현재 추정가')}
          {date('purchaseDate', '구매일')}
          {text('shop', '구매처', { list: options.shop })}
          {d.status === 'sold' && money('soldPrice', '판매가')}
          {d.status === 'sold' && date('soldDate', '판매일')}
        </Group>
        <section>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-[16px]">예약금과 잔금</h3>
            <Button size="sm" icon={Plus} onClick={() => setPays((p) => [...p, { key: ++payKey, kind: p.some((x) => x.kind === 'deposit') ? 'balance' : 'deposit', amount: '', dueDate: '', paidDate: '' }])}>내역 추가</Button>
          </div>
          {pays.length === 0 ? (
            <p className="text-[14px] text-ink2">나눠 낸 돈이 있을 때만 적으세요. 없으면 구매가와 구매일로 월별 지출에 들어갑니다.</p>
          ) : (
            <ul className="space-y-3">
              {pays.map((p, i) => {
                const up = (v: Partial<PayDraft>) => {
                  setPays((l) => l.map((x) => (x.key === p.key ? { ...x, ...v } : x)));
                  setErrors(({ [`pay-${i}`]: _d, ...rest }) => rest);
                };
                const n = `결제 ${i + 1}`;
                return (
                  <li key={p.key} className="border-t border-line pt-3">
                    <div className="grid grid-cols-[96px_1fr_36px] items-end gap-2">
                      <select aria-label={`${n} 종류`} className="field" value={p.kind} onChange={(e) => up({ kind: e.target.value as PaymentKind })}>{PAYMENT_KINDS.map((k) => <option key={k} value={k}>{PAYMENT_LABEL[k]}</option>)}</select>
                      <input aria-label={`${n} 금액`} aria-invalid={!!errors[`pay-${i}`]} inputMode="numeric" placeholder="금액" className="field num" value={p.amount} onChange={(e) => up({ amount: commas(e.target.value) })} />
                      <IconButton label={`${n} 지우기`} icon={X} onClick={() => setPays((l) => l.filter((x) => x.key !== p.key))} />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label className="text-[13px] text-ink2">낼 날짜<input type="date" className="field num mt-0.5 text-ink" value={p.dueDate} onChange={(e) => up({ dueDate: e.target.value })} /></label>
                      <label className="text-[13px] text-ink2">
                        <span className="flex justify-between">낸 날짜 {!p.paidDate && <button type="button" className="font-semibold text-accent underline underline-offset-2" onClick={() => up({ paidDate: todayISO() })}>오늘 냈어요</button>}</span>
                        <input type="date" className={clsx('field num mt-0.5', p.paidDate ? 'text-ink' : 'text-ink3')} value={p.paidDate} onChange={(e) => up({ paidDate: e.target.value })} />
                      </label>
                    </div>
                    {errors[`pay-${i}`] && <p className="mt-1 text-[12.5px] font-semibold text-red">{errors[`pay-${i}`]}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="space-y-3">
          <h3 className="text-[16px]">소장 상태</h3>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-[13px] font-semibold text-ink2">필요 여부</span>
            <Segmented label="필요 여부" value={d.selection} onChange={(v) => set('selection', v)} options={['', ...SELECTIONS].map((v) => ({ value: v, label: v || NO_SELECTION }))} />
          </div>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <Segmented label="박스" value={d.hasBox == null ? 'unknown' : d.hasBox ? 'yes' : 'no'} onChange={(v) => set('hasBox', v === 'unknown' ? null : v === 'yes')} options={[{ value: 'yes', label: '박스 있음' }, { value: 'no', label: '없음' }, { value: 'unknown', label: '모름' }]} />
            <Stars value={d.rating} onChange={(v) => set('rating', v)} />
          </div>
          <Field label="메모" error={errors.note}>{(p) => <textarea {...p} rows={3} className="field" value={d.note} onChange={(e) => set('note', e.target.value)} />}</Field>
          {text('refUrl', '참고 링크', { placeholder: 'https://' })}
        </section>
        {figure && (
          <section className="space-y-1 border-t border-line pt-4 text-[14px]">
            <p className="flex items-center gap-2">
              <MapPin size={16} className="text-ink3" aria-hidden />
              {cab ? <Link className="font-semibold underline underline-offset-4" href={toCab} onClick={follow(toCab)}>{cab.name} {tierNo}층</Link> : <span className="text-ink2">{figure.location ? `위치 ${figure.location}` : figure.status === 'owned' ? '아직 진열장에 놓지 않았습니다' : '보유 중일 때 진열할 수 있습니다'}</span>}
            </p>
            <p className="flex items-center gap-2">
              <ScanSearch size={16} className="text-ink3" aria-hidden />
              {scene ? <Link className="font-semibold underline underline-offset-4" href={toScene} onClick={follow(toScene)}>{scene.title}에서 보기</Link> : <span className="text-ink2">연결된 진열장 사진이 없습니다</span>}
            </p>
          </section>
        )}
      </form>
    </Modal>
  );
}

function Group({ title, cols = 2, children }: { title: string; cols?: 2 | 3; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[16px]">{title}</h3>
      <div className={clsx('grid gap-x-4 gap-y-3', cols === 3 ? 'grid-cols-3' : 'grid-cols-2')}>{children}</div>
    </section>
  );
}

function ImagePick({ figure, preview, onFile }: { figure: Pick<FigureView, 'image' | 'imageW' | 'imageH' | 'art' | 'category' | 'name' | 'character' | 'series'>; preview?: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const tone = useTones();
  const take = (f?: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('이미지 파일만 올릴 수 있습니다', { tone: 'error' });
    onFile(f);
  };
  return (
    <button
      type="button"
      onClick={() => ref.current?.click()}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
      className={clsx('group relative block w-[168px] shrink-0 pb-8', over && 'outline-2 outline-offset-2 outline-obi')}
    >
      <Cover figure={figure} tone={tone(figure.series)} src={preview} title={false} />
      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 border border-line2 py-1.5 text-[13px] font-semibold group-hover:bg-sunk">
        <ImagePlus size={15} aria-hidden /> 사진 바꾸기
      </span>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onClick={(e) => e.stopPropagation()} onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ''))} />
    </button>
  );
}

function ProductSearch({ onPick, initial }: { onPick: (h: ProductHit) => void; initial: string }) {
  const [q, setQ] = useState(initial);
  const [picked, setPicked] = useState<string | null>(null);
  const { data } = useQuery({ queryKey: ['product', q], queryFn: () => api<{ provider: string; hits: ProductHit[] }>(`/api/search?q=${encodeURIComponent(q)}`), enabled: q.trim().length > 0 && q !== picked, placeholderData: (p) => p });
  const open = q.trim() && q !== picked;
  return (
    <div>
      <Field label="제품 찾아서 채우기" hint={data ? `${data.provider}에서 찾습니다. 직접 적어도 됩니다.` : '데모 카탈로그에서 찾습니다. 직접 적어도 됩니다.'}>
        {(p) => (
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
            <input {...p} className="field pl-9!" placeholder="세레나, 꼬마콩, 그란…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing && open && data?.hits[0]) { setPicked(data.hits[0].character); setQ(data.hits[0].character); onPick(data.hits[0]); } } }} />
          </div>
        )}
      </Field>
      {open && data && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {data.hits.slice(0, 5).map((h) => (
            <li key={h.id}>
              <button type="button" className="flex w-full items-center gap-3 px-1 py-1.5 text-left hover:bg-sunk" onClick={() => { setPicked(h.character); setQ(h.character); onPick(h); }}>
                <FigureArt figure={{ image: null, art: h.art, category: h.category as Category, name: h.name, character: h.character }} shadow={false} className="h-10 w-10" />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{h.name}</span><span className="block truncate text-[13px] text-ink2">{h.series}, {h.manufacturer}</span></span>
                <span className="num text-[13px] text-ink2">{won(h.price)}</span>
              </button>
            </li>
          ))}
          {data.hits.length === 0 && <li className="px-1 py-3 text-[14px] text-ink2">찾은 제품이 없습니다. 아래에 직접 적어 주세요.</li>}
        </ul>
      )}
    </div>
  );
}
