'use client';
import { clsx } from 'clsx';
import { CalendarClock, Copy, PackageOpen, Plus, Rows3, TriangleAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useCabinets, useFigures, useSettings } from '@/client/data';
import { useUi } from '@/client/ui-state';
import { addMonths, dateLabel, displayName, PAYMENT_LABEL, todayISO, won, type FigureView } from '@/lib/domain';
import { findDuplicates } from '@/lib/duplicates';
import { computeStats, monthlyTimeline, type Bucket } from '@/lib/stats';
import { cabinetSize, CabinetView } from './CabinetView';
import { FigureArt } from './FigureArt';
import { Button, Empty } from './ui';

const MonthChart = dynamic(() => import('./MonthChart'), { ssr: false, loading: () => <div className="h-[300px]" /> });

export function Dashboard() {
  const figures = useFigures();
  const cabinets = useCabinets();
  const { owner, ignoredPairs } = useSettings();
  const { openFigure, openNew } = useUi();
  const today = todayISO();
  const s = useMemo(() => computeStats(figures, today), [figures, today]);
  const map = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  const dups = useMemo(() => findDuplicates(figures, new Set(ignoredPairs)), [figures, ignoredPairs]);

  if (!figures.length && !cabinets.length)
    return (
      <Empty title="아직 비어 있는 진열장입니다" action={<><Button variant="solid" icon={Plus} onClick={() => openNew()}>첫 피규어 추가</Button><Link href="/transfer?tab=import"><Button>CSV · JSON 가져오기</Button></Link><Link href="/transfer?tab=sample"><Button variant="ghost">샘플 넣어 보기</Button></Link></>}>
        피규어를 하나 추가하거나, 쓰던 목록을 가져오면 여기에 진열장과 지출이 그려집니다.
      </Empty>
    );
  const gain = s.value - s.cost;
  // 넓은 화면에서는 가장 높은 진열장이 화면 높이에 들어오는 만큼 함께 키운다. 축척은 모두 같다.
  const tall = { '--tall': Math.max(1, ...cabinets.map((c) => cabinetSize(c).h)) } as React.CSSProperties;
  return (
    <div className="space-y-14">
      <section className="grid grid-cols-[minmax(0,1fr)] items-end gap-x-12 gap-y-9 lg:grid-cols-[minmax(0,1fr)_340px] wide:grid-cols-[minmax(0,1fr)_clamp(400px,18vw,560px)] wide:items-start wide:gap-x-16">
        <div className="min-w-0">
          {cabinets.length ? (
            // 모든 진열장을 같은 축척으로 한 바닥에 세운다
            <div className="-mx-4 overflow-x-auto px-4 pb-9 pt-2 wide:-mx-10 wide:px-10">
              <div className="flex items-end gap-[3.5%] [--cm:9px] wide:[--cm:max(9px,calc((100dvh-250px)/var(--tall)))]" style={tall}>
                {cabinets.map((c) => {
                  const z = cabinetSize(c);
                  return (
                    <div key={c.id} style={{ flex: `${z.w} 1 0`, minWidth: z.w * 4, maxWidth: `calc(var(--cm) * ${z.w})` }}>
                      <CabinetView cabinet={c} figures={map} onPick={(id, e) => e.type === 'click' && openFigure(id)} lampKey="home" />
                      <Link href={`/planner?cabinet=${c.id}`} className="mt-5 inline-flex min-h-8 items-center gap-1.5 text-[14px] font-semibold text-ink2 hover:text-ink">
                        <Rows3 size={15} aria-hidden /> <span className="truncate">{c.name}</span>
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Empty title="진열장이 없습니다" action={<Link href="/planner"><Button icon={Rows3}>진열장 만들기</Button></Link>}>선반 크기를 넣으면 피규어를 실제 비율로 세워 볼 수 있습니다.</Empty>
          )}
        </div>
        <div className="lg:pb-[72px] wide:pb-0">
          <h1 className="text-[clamp(28px,3vw,40px)]">{owner ? `${owner}의` : '나의'} 진열장</h1>
          <p className="mt-2 text-[16px] text-ink2">
            <Count href="/collection?status=owned" n={s.owned} /> 보유, <Count href="/collection?status=preorder" n={s.preorder} /> 예약중, <Count href="/collection?status=wish" n={s.wish} /> 위시
          </p>
          <dl className="mt-6 border-t border-line2">
            <Row k="구매가 합계" v={won(s.cost)} />
            <Row k="현재 추정가" v={won(s.value)} strong note={s.estimatedCount ? <span className={gain >= 0 ? 'text-glass' : 'text-red'}>구매가보다 {won(Math.abs(gain))} {gain >= 0 ? '높음' : '낮음'}</span> : '추정가를 입력하면 차이를 보여 줍니다'} />
            <Row k="낸 예약금" v={won(s.depositPaid)} />
            <Row k="안 낸 예약금" v={won(s.depositUnpaid)} />
            <Row k="앞으로 낼 잔금" v={won(s.balanceUnpaid)} note={s.overdue > 0 ? <span className="inline-flex items-center gap-1 font-semibold text-red"><TriangleAlert size={13} aria-hidden />{won(s.overdue)}은 기한이 지났습니다</span> : undefined} />
          </dl>
          <Upcoming figures={figures} today={today} onOpen={openFigure} />
        </div>
      </section>

      {dups.length > 0 && (
        <Link href="/collection?dup=1" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-ctl bg-ambersoft px-5 py-3.5 hover:brightness-[.98]">
          <Copy size={18} className="text-amber" aria-hidden />
          <span className="font-semibold">중복으로 보이는 피규어가 {dups.length}쌍 있습니다</span>
          <span className="text-ink2">{dups.slice(0, 3).map((g) => g.items[0].name).join(', ')}</span>
          <span className="ml-auto text-[14px] font-semibold underline underline-offset-4">확인하기</span>
        </Link>
      )}

      <Months figures={figures} today={today} onOpen={openFigure} />

      <section>
        <h2 className="text-[24px]">무엇을 모았나</h2>
        <p className="mt-1 text-ink2">보유 중인 {s.owned}개 기준입니다. 항목을 누르면 컬렉션에서 볼 수 있습니다.</p>
        <div className="mt-6 grid gap-x-12 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
          <Bars title="작품" param="series" data={s.bySeries} />
          <Bars title="제조사" param="manufacturer" data={s.byManufacturer} />
          <Bars title="분류" param="category" data={s.byCategory} />
          <Bars title="스케일" param="scale" data={s.byScale} />
        </div>
      </section>
    </div>
  );
}

const Count = ({ href, n }: { href: string; n: number }) => (
  <Link href={href} className="num font-display text-[23px] font-bold text-ink decoration-2 underline-offset-4 hover:underline">{n}</Link>
);

function Row({ k, v, note, strong }: { k: string; v: string; note?: React.ReactNode; strong?: boolean }) {
  return (
    <div className="border-b border-line py-2.5">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-[14.5px] text-ink2">{k}</dt>
        <dd className={clsx('num whitespace-nowrap font-bold', strong ? 'text-[21px]' : 'text-[16px]')}>{v}</dd>
      </div>
      {note && <dd className="text-right text-[13px] text-ink2">{note}</dd>}
    </div>
  );
}

function Upcoming({ figures, today, onOpen }: { figures: FigureView[]; today: string; onOpen: (id: string) => void }) {
  const list = figures
    .filter((f) => f.status !== 'sold')
    .flatMap((f) => [
      ...f.payments.filter((p) => !p.paidDate && p.dueDate).map((p) => ({ key: p.id, f, date: p.dueDate!, text: `${PAYMENT_LABEL[p.kind]} ${won(p.amount)}`, late: p.dueDate! < today })),
      ...(f.releaseDate && f.releaseDate >= today ? [{ key: `r${f.id}`, f, date: f.releaseDate, text: '발매', late: false }] : []),
    ])
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8);
  if (!list.length) return null;
  const until = (d: string) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  return (
    <div className="mt-6">
      <h2 className="flex items-center gap-2 text-[17px]"><CalendarClock size={17} aria-hidden className="text-ink3" /> 다가오는 일정</h2>
      <ul className="mt-2">
        {list.map((u, i) => {
          const n = until(u.date);
          return (
            // 넓은 화면에는 자리가 남아 더 보여 준다
            <li key={u.key} className={i < 4 ? undefined : 'hidden wide:block'}>
              <button type="button" onClick={() => onOpen(u.f.id)} className="flex min-h-11 w-full items-center gap-3 rounded-ctl text-left hover:bg-sunk">
                <FigureArt figure={u.f} shadow={false} className="h-9 w-9 shrink-0" />
                <span className="min-w-0 flex-1 truncate"><b className="font-semibold">{displayName(u.f)}</b> {u.text}</span>
                <span className={clsx('num shrink-0 text-[13.5px] font-semibold', u.late ? 'text-red' : n <= 7 ? 'text-amber' : 'text-ink2')} title={dateLabel(u.date)}>{u.late ? `${-n}일 지남` : n === 0 ? '오늘' : n < 60 ? `${n}일 뒤` : dateLabel(u.date).slice(0, -1)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Months({ figures, today, onOpen }: { figures: FigureView[]; today: string; onOpen: (id: string) => void }) {
  const now = today.slice(0, 7);
  const cells = useMemo(() => monthlyTimeline(figures, addMonths(now, -11), 18), [figures, now]);
  const [pick, setPick] = useState(now);
  const cur = cells.find((c) => c.ym === pick) ?? cells[11];
  const [y, m] = cur.ym.split('-').map(Number);
  const byId = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);
  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[24px]">월별 지출과 발매</h2>
          <p className="mt-1 text-ink2">지난 1년과 앞으로 6개월입니다. 달을 누르면 내역이 나옵니다.</p>
        </div>
        <div className="flex gap-5 text-[13.5px] text-ink2">
          <span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-glassmark" />낸 돈</span>
          <span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-ambermark" />낼 돈</span>
        </div>
      </div>
      <div className="mt-5 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_340px] wide:grid-cols-[minmax(0,1fr)_clamp(400px,18vw,560px)] wide:gap-x-16">
        <div className="min-w-0 overflow-x-auto"><div className="min-w-[760px]"><MonthChart cells={cells} now={now} selected={cur.ym} onSelect={setPick} figures={byId} /></div></div>
        <div aria-live="polite" className="lg:border-l lg:border-line lg:pl-8">
          <h3 className="text-[20px]">{y}년 {m}월</h3>
          <p className="num mt-0.5 text-[14.5px] text-ink2">{cur.paid || cur.due ? [cur.paid && `낸 돈 ${won(cur.paid)}`, cur.due && `낼 돈 ${won(cur.due)}`].filter(Boolean).join(', ') : '지출이 없습니다'}</p>
          <ul className="mt-3 max-h-[230px] overflow-y-auto">
            {cur.payments.map((p, i) => (
              <li key={i}>
                <button type="button" onClick={() => onOpen(p.figureId)} className="num flex min-h-9 w-full items-center justify-between gap-3 rounded-ctl text-left text-[14.5px] hover:bg-sunk">
                  <span className="min-w-0 truncate"><span className="text-ink3">{Number(p.date.slice(8))}일</span> <b className="font-semibold">{p.name}</b> {PAYMENT_LABEL[p.kind]}</span>
                  <span className={clsx('shrink-0', !p.paid && 'font-semibold text-amber')}>{won(p.amount)}{!p.paid && ' 예정'}</span>
                </button>
              </li>
            ))}
            {cur.releases.map((r) => (
              <li key={r.figureId}>
                <button type="button" onClick={() => onOpen(r.figureId)} className="num flex min-h-9 w-full items-center gap-2 rounded-ctl text-left text-[14.5px] hover:bg-sunk">
                  <span className="min-w-0 flex-1 truncate"><span className="text-ink3">{Number(r.date.slice(8))}일</span> <b className="font-semibold">{r.name}</b></span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-ink2"><PackageOpen size={14} aria-hidden />발매</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Bars({ title, param, data }: { title: string; param: string; data: Bucket[] }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.count));
  const shown = all ? data : data.slice(0, 6);
  return (
    <div>
      <h3 className="text-[17px]">{title}</h3>
      {data.length === 0 && <p className="mt-2 text-[14px] text-ink2">보유한 피규어가 없습니다.</p>}
      <ul className="mt-2">
        {shown.map((b) => (
          <li key={b.key}>
            <button type="button" onClick={() => router.push(`/collection?status=owned&${param}=${encodeURIComponent(b.key || '-')}`)} className="group block w-full py-1.5 text-left">
              <span className="flex justify-between gap-3 text-[14px]">
                <span className={clsx('truncate group-hover:underline group-hover:underline-offset-4', !b.key && 'text-ink3')}>{b.label}</span>
                <span className="num font-semibold">{b.count}</span>
              </span>
              <span className="mt-1 block h-[7px]"><span className="block h-full rounded-r-[3px] bg-glassmark transition-[width] duration-500" style={{ width: `${(b.count / max) * 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
      {data.length > 6 && <Button variant="ghost" size="sm" className="-ml-2.5 mt-1" onClick={() => setAll(!all)}>{all ? '접기' : `${data.length - 6}개 더 보기`}</Button>}
    </div>
  );
}
