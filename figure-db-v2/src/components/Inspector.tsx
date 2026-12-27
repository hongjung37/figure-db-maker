'use client';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, ExternalLink, MapPin, PenLine, ScanSearch, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useCabinets, useFigures, useScenes, useTones } from '@/client/data';
import { dialogOpen, isTyping } from '@/client/history';
import { useUi } from '@/client/ui-state';
import { CATEGORY_LABEL, dateLabel, displayName, isGoods, PAYMENT_LABEL, won, type FigureView } from '@/lib/domain';
import { autoPurchase } from '@/lib/purchase';
import { Cover } from './Cover';
import { FigurePhotos } from './FigurePhotos';
import { Button, IconButton, Modal, SelectionMark, Stars, StatusBadge } from './ui';

/** 옆에 붙일 자리가 있는 폭 */
const ROOMY = '(min-width: 80rem)';
const useRoomy = () =>
  useSyncExternalStore(
    (cb) => {
      const m = matchMedia(ROOMY);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => matchMedia(ROOMY).matches,
    () => true,
  );

/** 고른 피규어를 옆에 펼친다. 목록은 그대로 두고 계속 고를 수 있다. 좁은 화면에서는 창으로 연다. */
export function Inspector() {
  const { picked, pick, unpick } = useUi();
  const figures = useFigures();
  const roomy = useRoomy();
  const f = picked && figures.find((x) => x.id === picked.id);
  const ids = useMemo(() => (picked ? picked.list.filter((id) => figures.some((x) => x.id === id)) : []), [picked, figures]);
  const at = f ? ids.indexOf(f.id) : -1;
  const step = (d: 1 | -1) => pick(ids[(at + d + ids.length) % ids.length], ids);
  const many = at >= 0 && ids.length > 1;
  const live = useRef({ step, many, unpick });
  useEffect(() => { live.current = { step, many, unpick }; });
  const open = !!f;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      // 창으로 열렸을 때의 Esc는 dialog가 맡는다. 위에 다른 창이 떠 있으면 건드리지 않는다
      if (roomy && dialogOpen()) return;
      if (e.key === 'Escape' && roomy) live.current.unpick();
      else if (live.current.many && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); live.current.step(e.key === 'ArrowRight' ? 1 : -1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, roomy]);
  if (!f) return null;
  const body = (
    <>
      <div className="sticky top-0 z-10 flex items-center border-b border-line bg-panel px-3 py-1.5">
        <IconButton label="닫기" icon={X} onClick={unpick} />
        {many && (
          <div className="ml-auto flex items-center">
            <span className="num mr-2 text-[13px] text-ink2"><b className="text-ink">{at + 1}</b> / {ids.length}</span>
            <IconButton label="이전 피규어 (←)" icon={ChevronLeft} onClick={() => step(-1)} />
            <IconButton label="다음 피규어 (→)" icon={ChevronRight} onClick={() => step(1)} />
          </div>
        )}
      </div>
      <Detail key={f.id} figure={f} />
    </>
  );
  if (!roomy) return <Modal open onClose={unpick} title={displayName(f)} kind="sheet" width={440} headless><div className="min-h-full bg-panel">{body}</div></Modal>;
  return <aside aria-label="고른 피규어" className="bar-on-hover sticky top-0 z-30 h-dvh w-[380px] shrink-0 overflow-y-auto border-l border-line bg-panel wide:w-[460px]">{body}</aside>;
}

/** 이름표 아래에 값을 둔 두 칸짜리 표. 비어 있는 값은 싣지 않는다 */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== '' && v != null && v !== false);
  if (!shown.length) return null;
  return (
    <dl className="num grid grid-cols-2 gap-x-5 gap-y-3.5">
      {shown.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-[12.5px] text-ink3">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
    </dl>
  );
}

const link = 'underline decoration-line2 underline-offset-4 hover:decoration-ink';

function Detail({ figure: f }: { figure: FigureView }) {
  const { openFigure, unpick } = useUi();
  const all = useFigures();
  const cabinets = useCabinets();
  const scenes = useScenes();
  const tone = useTones();
  const goods = isGoods(f);
  const name = displayName(f);
  const cab = f.placement && cabinets.find((c) => c.id === f.placement!.cabinetId);
  const tierNo = cab ? cab.tiers.findIndex((t) => t.id === f.placement!.tierId) + 1 : 0;
  const scene = f.box && scenes.find((s) => s.id === f.box!.sceneId);
  const pays = f.payments.filter((p) => p !== autoPurchase(f, f.payments));
  const gain = f.price != null && f.estimate != null ? f.estimate - f.price : 0;
  const others = all.filter((x) => x.id !== f.id);
  const month = f.purchaseDate?.slice(0, 7);
  // 옆으로 건너뛸 수 있는 관계들. 하나도 없는 관계는 싣지 않는다
  const links = ([
    ['같은 작품', f.series ? others.filter((x) => x.series === f.series) : []],
    ['같은 선반', cab ? cab.placements.filter((p) => p.tierId === f.placement!.tierId).sort((a, b) => a.x - b.x).flatMap((p) => others.find((x) => x.id === p.figureId) ?? []) : []],
    ['같은 달에 산 것', month ? others.filter((x) => x.purchaseDate?.startsWith(month)) : []],
    ['같은 제조사', f.manufacturer ? others.filter((x) => x.manufacturer === f.manufacturer) : []],
  ] as [string, FigureView[]][]).filter(([, l]) => l.length);
  return (
    <div className="space-y-6 px-5 pb-10 pt-5">
      <Cover figure={f} tone={tone(f.series)} />
      <header>
        <p className="flex min-h-6 items-center gap-3"><StatusBadge status={f.status} /><SelectionMark value={f.selection} /><Stars value={f.rating} /></p>
        <h2 className="mt-1 text-[28px] font-extrabold leading-tight">{name}</h2>
        {goods && f.character && f.character !== name && <p className="mt-0.5 text-[15px] text-ink2">{f.character}</p>}
        {f.name !== name && <p className="mt-0.5 text-[15px] text-ink2">{f.name}</p>}
      </header>
      <Button variant="solid" icon={PenLine} className="w-full" onClick={() => openFigure(f.id)}>고치기</Button>
      {f.note && <p className="whitespace-pre-line text-[14.5px] leading-relaxed text-ink2">{f.note}</p>}
      <FigurePhotos figure={f} />
      <Facts rows={[
        ['작품', f.series && <Link href={`/collection?${goods ? 'tab=goods&' : ''}series=${encodeURIComponent(f.series)}`} className={link}>{f.series}</Link>],
        ['제조사', f.manufacturer],
        ['수량', f.quantity > 1 && `${f.quantity}개`],
        ['구매가', f.price != null && won(f.price)],
        ['추정가', f.estimate != null && <>{won(f.estimate)}{!!gain && <span className={clsx('block text-[12.5px]', gain > 0 ? 'text-pos' : 'text-red')}>{won(Math.abs(gain))} {gain > 0 ? '높음' : '낮음'}</span>}</>],
        ['구매일', f.purchaseDate && dateLabel(f.purchaseDate)],
        ['구매처', f.shop],
        ['분류', [CATEGORY_LABEL[f.category], f.subtype].filter(Boolean).join(', ')],
        ['스케일', f.scale],
        ['높이', f.height != null && `${f.height}cm`],
        ['폭과 깊이', (f.width != null || f.depth != null) && [f.width, f.depth].map((v) => (v == null ? '모름' : `${v}cm`)).join(', ')],
        ['장르', f.genre],
        ['발매일', f.releaseDate && dateLabel(f.releaseDate)],
        ['판매가', f.status === 'sold' && f.soldPrice != null && won(f.soldPrice)],
        ['판매일', f.status === 'sold' && f.soldDate && dateLabel(f.soldDate)],
        ['박스', f.hasBox == null ? '' : f.hasBox ? '있음' : '없음'],
        ['참고', f.refUrl && <a href={f.refUrl} target="_blank" rel="noreferrer noopener" className={clsx(link, 'inline-flex max-w-full items-center gap-1')}><span className="truncate">{f.refUrl.replace(/^https?:\/\//i, '')}</span><ExternalLink size={13} className="shrink-0" aria-hidden /></a>],
      ]} />
      {pays.length > 0 && (
        <section>
          <h3 className="text-[14px]">예약금과 잔금</h3>
          <ul className="num mt-1.5 border-t border-line">
            {pays.map((p) => <li key={p.id} className="flex justify-between gap-3 border-b border-line py-2 text-[14px]"><span>{PAYMENT_LABEL[p.kind]} <b className="ml-1">{won(p.amount)}</b></span><span className={p.paidDate ? 'text-ink2' : 'font-semibold text-amber'}>{p.paidDate ? `${dateLabel(p.paidDate)} 냄` : p.dueDate ? `${dateLabel(p.dueDate)}까지` : '아직 안 냄'}</span></li>)}
          </ul>
        </section>
      )}
      <section className="space-y-1.5 text-[14px]">
        {(cab || !goods || f.location) && <p className="flex items-center gap-2">
          <MapPin size={16} className="shrink-0 text-ink3" aria-hidden />
          {cab ? <Link className={link} href={`/planner?cabinet=${cab.id}&figure=${f.id}`} onClick={unpick}>{cab.name} {tierNo}층</Link> : <span className="text-ink2">{f.location ? `위치 ${f.location}` : f.status === 'owned' ? '아직 진열장에 놓지 않았습니다' : '보유 중일 때 진열할 수 있습니다'}</span>}
        </p>}
        {scene && <p className="flex items-center gap-2"><ScanSearch size={16} className="shrink-0 text-ink3" aria-hidden /><Link className={link} href={`/scan/${scene.id}?box=${f.box!.id}`} onClick={unpick}>{scene.title}에서 보기</Link></p>}
      </section>
      {links.map(([label, list]) => <Linked key={label} label={label} list={list} from={f} tone={tone} />)}
    </div>
  );
}

function Linked({ label, list, from, tone }: { label: string; list: FigureView[]; from: FigureView; tone: (s: string) => number }) {
  const { pick } = useUi();
  const ids = [from.id, ...list.map((x) => x.id)];
  return (
    <section>
      <h3 className="flex items-baseline justify-between text-[14px]">{label}<span className="num text-[12.5px] font-normal text-ink3">{list.length}개</span></h3>
      <ul className="mt-2 grid grid-cols-5 gap-1.5">
        {list.slice(0, 5).map((x) => <li key={x.id}><button type="button" title={x.name} onClick={() => pick(x.id, ids)} className="block w-full transition-transform hover:-translate-y-0.5"><Cover figure={x} tone={tone(x.series)} title={false} /></button></li>)}
      </ul>
    </section>
  );
}
