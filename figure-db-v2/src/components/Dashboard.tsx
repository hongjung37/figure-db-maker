'use client';
import { clsx } from 'clsx';
import { PackageOpen, Plus, Rows3, TriangleAlert } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useCabinets, useFigures, useSettings, useTones } from '@/client/data';
import { useUi } from '@/client/ui-state';
import { addMonths, dateLabel, displayName, isGoods, PAYMENT_LABEL, todayISO, won, type FigureView } from '@/lib/domain';
import { heapOf } from '@/lib/goods';
import { findDuplicates } from '@/lib/duplicates';
import { picturesFirst } from '@/lib/cover';
import { computeStats, monthlyTimeline, type Bucket } from '@/lib/stats';
import { cabinetSize, CabinetView } from './CabinetView';
import { CoverRow } from './collection/Gallery';
import { Cover } from './Cover';
import { FlowChart } from './FlowChart';
import { Button, Empty } from './ui';

const MonthChart = dynamic(() => import('./MonthChart'), { ssr: false, loading: () => <div className="h-[300px]" /> });

export function Dashboard() {
  const everything = useFigures();
  // 홈은 진열장이다. 굿즈는 개수만 알리고, 다가오는 일정에서만 함께 본다
  const figures = useMemo(() => everything.filter((f) => !isGoods(f)), [everything]);
  const goods = useMemo(() => heapOf(everything.filter((f) => isGoods(f) && f.status === 'owned')), [everything]);
  const cabinets = useCabinets();
  const { owner, ignoredPairs } = useSettings();
  const { openNew, pick, picked } = useUi();
  const tone = useTones();
  const today = todayISO();
  const s = useMemo(() => computeStats(figures, today), [figures, today]);
  const map = useMemo(() => new Map(everything.map((f) => [f.id, f])), [everything]);
  const dups = useMemo(() => findDuplicates(figures, new Set(ignoredPairs)), [figures, ignoredPairs]);

  if (!everything.length && !cabinets.length)
    return (
      <Empty title="아직 비어 있는 진열장입니다" action={<><Button variant="solid" icon={Plus} onClick={() => openNew()}>첫 피규어 추가</Button><Link href="/transfer?tab=import"><Button>CSV · JSON 가져오기</Button></Link><Link href="/transfer?tab=sample"><Button variant="ghost">샘플 넣어 보기</Button></Link></>}>
        피규어를 하나 추가하거나, 쓰던 목록을 가져오면 여기에 재킷과 수집 흐름이 그려집니다.
      </Empty>
    );
  const gain = s.value - s.cost;
  // 넓은 화면에서는 가장 높은 진열장이 화면 높이에 들어오는 만큼 함께 키운다. 축척은 모두 같다.
  const tall = { '--tall': Math.max(1, ...cabinets.map((c) => cabinetSize(c).h)) } as React.CSSProperties;
  const recent = figures.filter((f) => f.status === 'owned').sort((x, y) => (y.purchaseDate ?? y.createdAt).localeCompare(x.purchaseDate ?? x.createdAt)).slice(0, 12);
  return (
    <div className="space-y-16">
      <div>
        <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-5">
          <div>
            <h1 className="text-[clamp(32px,3.2vw,56px)] font-extrabold leading-[1.1]">{owner ? `${owner}의` : '나의'} 진열장</h1>
            <p className="mt-1.5 flex flex-wrap gap-x-5 text-ink2">
              <Count href="/collection?status=owned" n={s.owned} label="보유" /><Count href="/collection?status=preorder" n={s.preorder} label="예약중" /><Count href="/collection?status=wish" n={s.wish} label="위시" />{goods.rows > 0 && <Count href="/collection?tab=goods&status=owned" n={goods.quantity} label="굿즈" />}
            </p>
          </div>
          <dl className="grid w-full grid-cols-2 gap-x-9 gap-y-3 sm:flex sm:w-auto sm:flex-wrap">
            <Sum k="구매가 합계" v={won(s.cost)} />
            <Sum k="현재 추정가" v={won(s.value)} note={s.estimatedCount ? <span className={gain >= 0 ? 'text-pos' : 'text-red'}>{won(Math.abs(gain))} {gain >= 0 ? '높음' : '낮음'}</span> : '적은 추정가가 없습니다'} />
            <Sum k="낸 예약금" v={won(s.depositPaid)} />
            <Sum k="안 낸 예약금" v={won(s.depositUnpaid)} />
            <Sum k="앞으로 낼 잔금" v={won(s.balanceUnpaid)} note={s.overdue > 0 ? <span className="inline-flex items-center gap-1 font-semibold text-red"><TriangleAlert size={13} aria-hidden />{won(s.overdue)} 기한 지남</span> : undefined} />
          </dl>
        </header>
        <div className="mt-8"><FlowChart figures={figures} tone={tone} picked={picked?.id} onPick={pick} /></div>
        {dups.length > 0 && (
          <p className="mt-4 text-[13.5px] text-ink2">
            중복으로 보이는 피규어가 {dups.length}쌍 있습니다. {dups.slice(0, 3).map((g) => g.items[0].name).join(', ')} <Link href="/collection?dup=1" className="ml-1 font-semibold text-amber underline underline-offset-4">비교하기</Link>
          </p>
        )}
      </div>

      {recent.length > 0 && (
        <CoverRow
          title="최근에 들인 피규어"
          more={<Link href="/collection?sort=purchaseDate:desc" className="text-[14px] text-ink2 underline decoration-line2 underline-offset-4 hover:text-ink hover:decoration-ink">모두 보기</Link>}
          list={recent}
          tone={tone}
          picked={picked?.id}
          onOpen={(id) => pick(id, recent.map((f) => f.id))}
        />
      )}

      {/* 일정이 하나도 없으면 작품이 폭을 다 쓴다 */}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-14 xl:has-[>:nth-child(2)]:grid-cols-[minmax(0,1fr)_minmax(320px,.42fr)]">
        <Albums figures={figures} works={s.bySeries} tone={tone} />
        <Upcoming figures={everything} today={today} tone={tone} onOpen={pick} />
      </section>

      <section className="min-w-0">
        <h2 className="text-[20px]">진열장</h2>
        {cabinets.length ? (
          // 모든 진열장을 같은 축척으로 한 바닥에 세운다
          <div className="-mx-4 overflow-x-auto px-4 pb-6 pt-5">
            <div className="flex items-end gap-[3.5%] [--cm:9px] wide:[--cm:max(9px,calc((100dvh-250px)/var(--tall)))]" style={tall}>
              {cabinets.map((c) => {
                const z = cabinetSize(c);
                return (
                  <div key={c.id} style={{ flex: `${z.w} 1 0`, minWidth: z.w * 4, maxWidth: `calc(var(--cm) * ${z.w})` }}>
                    <CabinetView cabinet={c} figures={map} selected={picked?.id} onPick={(id, e) => e.type === 'click' && pick(id, c.placements.map((p) => p.figureId))} lampKey="home" />
                    <Link href={`/planner?cabinet=${c.id}`} className="mt-3 flex min-h-8 items-baseline justify-between gap-3 text-[14px] hover:underline hover:underline-offset-4">
                      <b className="truncate font-bold">{c.name}</b><span className="num shrink-0 text-[13px] text-ink2">{c.placements.length}개</span>
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <Empty title="진열장이 없습니다" action={<Link href="/planner"><Button icon={Rows3}>진열장 만들기</Button></Link>}>선반 크기를 넣으면 피규어를 실제 비율로 세워 볼 수 있습니다.</Empty>
        )}
      </section>

      <Months figures={figures} today={today} onOpen={pick} goods={everything.length > figures.length} />

      <section>
        <h2 className="text-[20px]">무엇을 모았나</h2>
        <p className="mt-0.5 text-[13.5px] text-ink2">보유 중인 {s.owned}개 기준입니다. 항목을 누르면 컬렉션에서 볼 수 있습니다.</p>
        <div className="mt-5 grid gap-x-12 gap-y-10 md:grid-cols-3">
          <Bars title="제조사" param="manufacturer" data={s.byManufacturer} />
          <Bars title="분류" param="category" data={s.byCategory} />
          <Bars title="스케일" param="scale" data={s.byScale} />
        </div>
      </section>
    </div>
  );
}

type Tone = (series: string) => number;

const Count = ({ href, n, label }: { href: string; n: number; label: string }) => (
  <Link href={href} className="num text-[14.5px] hover:text-ink hover:underline hover:underline-offset-4">{label} <b className="font-extrabold text-ink">{n}</b></Link>
);

function Sum({ k, v, note }: { k: string; v: string; note?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[12.5px] text-ink3">{k}</dt>
      <dd className="num whitespace-nowrap text-[clamp(17px,1.25vw,24px)] font-bold tracking-[-0.03em]">{v}</dd>
      {note && <dd className="num text-[12.5px] text-ink2">{note}</dd>}
    </div>
  );
}

/** 작품을 앨범처럼 꽂아 둔다. 뒤의 재킷은 같은 작품의 다른 피규어다 */
function Albums({ figures, works, tone }: { figures: FigureView[]; works: Bucket[]; tone: Tone }) {
  const [all, setAll] = useState(false);
  const FEW = 6;
  if (!works.length) return null;
  return (
    <div>
      <h2 className="text-[20px]">작품</h2>
      <ul className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(340px,100%),1fr))] gap-x-8 gap-y-6">
        {(all ? works : works.slice(0, FEW)).map((w) => {
          const mine = picturesFirst(figures.filter((f) => f.status === 'owned' && f.series === w.key));
          return (
            <li key={w.key}>
              <Link href={`/collection?status=owned&series=${encodeURIComponent(w.key || '-')}`} className="group flex items-center gap-5">
                <span className="flex w-[196px] shrink-0">
                  {mine.slice(0, 4).map((f, i) => <span key={f.id} className={clsx('relative block w-[112px] shrink-0 transition-transform duration-200', i > 0 && '-ml-[84px] group-hover:translate-x-1')} style={{ zIndex: 5 - i }}><Cover figure={f} tone={tone(f.series)} behind={i > 0} /></span>)}
                </span>
                <span className="min-w-0">
                  <b className={clsx('block text-[16px] font-bold leading-snug tracking-[-0.02em] group-hover:underline group-hover:underline-offset-4', !w.key && 'text-ink3')}>{w.label}</b>
                  <span className="num block text-[13px] text-ink2">{w.count}개</span>
                  {mine.some((f) => f.price != null) && <span className="num block text-[13px] text-ink2">{won(mine.reduce((n, f) => n + (f.price ?? 0), 0))}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {works.length > FEW && <Button variant="ghost" size="sm" className="-ml-2.5 mt-3" onClick={() => setAll(!all)}>{all ? '접기' : `${works.length - FEW}개 작품 더 보기`}</Button>}
    </div>
  );
}

function Upcoming({ figures, today, tone, onOpen }: { figures: FigureView[]; today: string; tone: Tone; onOpen: (id: string) => void }) {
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
    <div>
      <h2 className="text-[20px]">다가오는 일정</h2>
      <ul className="mt-4 border-t border-line">
        {list.map((u, i) => {
          const n = until(u.date);
          return (
            // 넓은 화면에는 자리가 남아 더 보여 준다
            <li key={u.key} className={clsx('border-b border-line', i >= 6 && 'hidden wide:block')}>
              <button type="button" onClick={() => onOpen(u.f.id)} className="flex w-full items-center gap-3.5 py-2 text-left hover:bg-sunk">
                <span className="w-12 shrink-0"><Cover figure={{ ...u.f, status: undefined }} tone={tone(u.f.series)} title={false} /></span>
                <span className="min-w-0 flex-1"><b className="block truncate font-bold">{displayName(u.f)}</b><span className="num block truncate text-[13px] text-ink2">{u.text}</span></span>
                <span className={clsx('num shrink-0 text-[13.5px] font-semibold', u.late ? 'text-red' : n <= 7 ? 'text-amber' : 'text-ink2')} title={dateLabel(u.date)}>{u.late ? `${-n}일 지남` : n === 0 ? '오늘' : n < 60 ? `${n}일 뒤` : dateLabel(u.date).slice(0, -1)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Months({ figures, today, onOpen, goods }: { figures: FigureView[]; today: string; onOpen: (id: string) => void; goods: boolean }) {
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
          <h2 className="text-[20px]">월별 지출과 발매</h2>
          <p className="mt-0.5 text-[13.5px] text-ink2">지난 1년과 앞으로 6개월입니다. 달을 누르면 내역이 나옵니다. {goods && '굿즈는 통계에서 함께 봅니다. '}<Link href="/stats" className="whitespace-nowrap underline decoration-line2 underline-offset-4 hover:text-ink hover:decoration-ink">연도별로 보기</Link></p>
        </div>
        <div className="flex gap-5 text-[13.5px] text-ink2">
          <span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-mark" />낸 돈</span>
          <span className="flex items-center gap-2"><i className="size-3 rounded-[2px] bg-ambermark" />낼 돈</span>
        </div>
      </div>
      <div className="mt-5 grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_320px] wide:grid-cols-[minmax(0,1fr)_clamp(400px,18vw,560px)] wide:gap-x-16">
        <div className="min-w-0 overflow-x-auto"><div className="min-w-[760px]"><MonthChart cells={cells} now={now} selected={cur.ym} onSelect={setPick} figures={byId} /></div></div>
        <div aria-live="polite" className="xl:border-l xl:border-line xl:pl-8">
          <h3 className="text-[18px]">{y}년 {m}월</h3>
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
      <h3 className="text-[15px]">{title}</h3>
      {data.length === 0 && <p className="mt-2 text-[14px] text-ink2">보유한 피규어가 없습니다.</p>}
      <ul className="mt-2">
        {shown.map((b) => (
          <li key={b.key}>
            <button type="button" onClick={() => router.push(`/collection?status=owned&${param}=${encodeURIComponent(b.key || '-')}`)} className="group block w-full py-1.5 text-left">
              <span className="flex justify-between gap-3 text-[14px]">
                <span className={clsx('truncate group-hover:underline group-hover:underline-offset-4', !b.key && 'text-ink3')}>{b.label}</span>
                <span className="num font-semibold">{b.count}</span>
              </span>
              <span className="mt-1 block h-[5px] bg-sunk"><span className="block h-full bg-mark transition-[width] duration-500" style={{ width: `${(b.count / max) * 100}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
      {data.length > 6 && <Button variant="ghost" size="sm" className="-ml-2.5 mt-1" onClick={() => setAll(!all)}>{all ? '접기' : `${data.length - 6}개 더 보기`}</Button>}
    </div>
  );
}
