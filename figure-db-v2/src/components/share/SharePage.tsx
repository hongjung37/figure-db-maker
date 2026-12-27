'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Copy, ExternalLink, FileImage, Image as ImageIcon, Link2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api, errorText } from '@/client/api';
import { useCabinets, useFigures, useSaveSettings, useSettings } from '@/client/data';
import { dataUri, embedFont, saveBlob, svgToPng } from '@/client/download';
import { toast } from '@/client/toast';
import { displayName, isGoods, STATUS_LABEL, STATUSES, wonShort, todayISO, type FigureView, type Status } from '@/lib/domain';
import { toShowItem } from '@/lib/show-items';
import { FORMATS, showcaseSvg, type ShowOptions } from '@/lib/showcase';
import { firstIssue, shareInput, type ShareConfig } from '@/lib/validate';
import type { ShareInfo } from '@/server/shares';
import { FigureArt } from '../FigureArt';
import { Button, Checkbox, Empty, Field, IconButton, Segmented } from '../ui';

const MAX = 14;

export function SharePage() {
  const { owner: savedOwner } = useSettings();
  const saveSettings = useSaveSettings();
  const [owner, setOwner] = useState(savedOwner);
  useEffect(() => setOwner(savedOwner), [savedOwner]);
  const keepOwner = () => owner.trim() !== savedOwner && void saveSettings({ owner: owner.trim() }).catch((e) => toast(errorText(e), { tone: 'error' }));
  return (
    <div className="space-y-16">
      <Card owner={owner} setOwner={setOwner} keepOwner={keepOwner} />
      <Links owner={owner} />
    </div>
  );
}

function Card({ owner, setOwner, keepOwner }: { owner: string; setOwner: (v: string) => void; keepOwner: () => void }) {
  const everything = useFigures();
  const figures = useMemo(() => everything.filter((f) => !isGoods(f)), [everything]);
  const cabinets = useCabinets();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [format, setFormat] = useState<ShowOptions['format']>('portrait');
  const [theme, setTheme] = useState<ShowOptions['theme']>('night');
  const [names, setNames] = useState(true);
  const [value, setValue] = useState(false);
  const [source, setSource] = useState('best');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<'' | 'png' | 'svg'>('');

  const owned = useMemo(() => figures.filter((f) => f.status === 'owned'), [figures]);
  const chosen = useMemo((): FigureView[] => {
    if (source === 'pick') return everything.filter((f) => picked.has(f.id));
    const cab = cabinets.find((c) => c.id === source);
    if (cab) {
      const on = new Set(cab.placements.map((p) => p.figureId));
      // 진열장을 골랐으면 함께 놓은 굿즈도 세운다
      return everything.filter((f) => f.status === 'owned' && on.has(f.id));
    }
    // 평점, 추정가 순. 같은 제품은 하나만 세운다
    const seen = new Set<string>();
    return [...owned].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.estimate ?? b.price ?? 0) - (a.estimate ?? a.price ?? 0)).filter((f) => !seen.has(f.name) && seen.add(f.name));
  }, [source, everything, owned, cabinets, picked]);
  const shown = chosen.slice(0, MAX);
  const series = new Set(owned.map((f) => f.series).filter(Boolean)).size;
  const makers = new Set(owned.map((f) => f.manufacturer).filter(Boolean)).size;
  const options: ShowOptions = {
    title: title.trim() || (owner.trim() ? `${owner.trim()}의 진열장` : '나의 진열장'), owner: owner.trim(), message, format, theme, names,
    facts: [{ label: '소장', value: `${owned.length}개` }, { label: '작품', value: `${series}개` }, { label: '제조사', value: `${makers}곳` }, ...(value ? [{ label: '추정가 합계', value: `${wonShort(owned.reduce((n, f) => n + (f.estimate ?? f.price ?? 0), 0))}원` }] : [{ label: '예약중', value: `${figures.filter((f) => f.status === 'preorder').length}개` }])],
  };
  const items = shown.map(toShowItem);
  const svg = showcaseSvg(items, options);

  async function download(kind: 'png' | 'svg') {
    setBusy(kind);
    try {
      const packed = await Promise.all(items.map(async (i) => ({ ...i, href: await dataUri(i.href) })));
      const text = svg.replace(/<[^>]+>/g, '') + '…';
      const out = showcaseSvg(packed, options, await embedFont('Hahmlet Variable', text));
      const name = `figure-db-showcase-${todayISO()}`;
      const { w, h } = FORMATS[format];
      saveBlob(kind === 'svg' ? new Blob([out], { type: 'image/svg+xml' }) : await svgToPng(out, w, h, 2), `${name}.${kind}`);
      toast(`${kind.toUpperCase()}로 내려받았습니다`);
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    } finally {
      setBusy('');
    }
  }

  if (!figures.length) return <Empty title="보여 줄 피규어가 없습니다">피규어를 추가하면 쇼케이스 카드를 만들 수 있습니다.</Empty>;
  return (
    <section>
      <h1 className="text-[28px] font-extrabold">쇼케이스 카드</h1>
      <p className="mt-1 text-ink2">진열장을 한 장으로 담아 커뮤니티나 메신저에 올릴 수 있습니다. 피규어 크기는 실제 비율입니다.</p>
      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex justify-center rounded-ctl bg-sunk p-4 sm:p-8">
          {/* 문자열은 showcaseSvg가 모든 글자를 이스케이프해 만든 것이다 */}
          <div role="img" aria-label={`${options.title} 미리보기`} className="w-full shadow-[0_18px_50px_rgb(var(--shade)/.35)] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" style={{ maxWidth: `min(100%, ${(780 * FORMATS[format].w) / FORMATS[format].h}px)` }} dangerouslySetInnerHTML={{ __html: svg }} />
        </div>
        <div className="space-y-5">
          <Field label="닉네임">{(p) => <input {...p} className="field" maxLength={40} value={owner} onChange={(e) => setOwner(e.target.value)} onBlur={keepOwner} />}</Field>
          <Field label="제목">{(p) => <input {...p} className="field" maxLength={60} placeholder={options.title} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="한마디">{(p) => <input {...p} className="field" maxLength={80} placeholder="올해는 여기까지" value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
          <Field label="세울 피규어" hint={chosen.length > MAX ? `${chosen.length}개 중 ${MAX}개까지 담습니다` : `${shown.length}개`}>
            {(p) => (
              <select {...p} className="field" value={source} onChange={(e) => { setSource(e.target.value); if (e.target.value === 'pick' && !picked.size) setPicked(new Set(shown.map((f) => f.id))); }}>
                <option value="best">평점 높은 순</option>
                {cabinets.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                <option value="pick">직접 고르기</option>
              </select>
            )}
          </Field>
          {source === 'pick' && (
            <ul className="grid max-h-60 grid-cols-5 gap-1 overflow-y-auto rounded-ctl border border-line p-1.5">
              {everything.filter((f) => f.status !== 'sold' && (!isGoods(f) || picked.has(f.id))).map((f) => {
                const on = picked.has(f.id);
                return <li key={f.id}><button type="button" aria-pressed={on} aria-label={f.name} title={f.name} onClick={() => setPicked((s) => { const n = new Set(s); if (on) n.delete(f.id); else n.add(f.id); return n; })} className={clsx('w-full rounded-[3px] p-1', on ? 'bg-marksoft outline-2 -outline-offset-2 outline-mark' : 'opacity-60 hover:opacity-100')}><FigureArt figure={f} shadow={false} className="h-14 w-full" /><span className="block truncate text-[11.5px]">{displayName(f)}</span></button></li>;
              })}
            </ul>
          )}
          <div><p className="mb-1.5 text-[13px] font-semibold text-ink2">모양</p><Segmented label="모양" value={format} onChange={setFormat} options={(Object.keys(FORMATS) as ShowOptions['format'][]).map((k) => ({ value: k, label: FORMATS[k].label }))} /></div>
          <div><p className="mb-1.5 text-[13px] font-semibold text-ink2">조명</p><Segmented label="조명" value={theme} onChange={setTheme} options={[{ value: 'night', label: '밤' }, { value: 'day', label: '낮' }]} /></div>
          <div className="flex flex-col"><Checkbox label="이름 적기" checked={names} onChange={setNames} /><Checkbox label="추정가 합계 보이기" checked={value} onChange={setValue} /></div>
          <div className="grid grid-cols-2 gap-2"><Button variant="solid" icon={ImageIcon} disabled={!!busy || !shown.length} onClick={() => void download('png')}>{busy === 'png' ? '만드는 중' : 'PNG 받기'}</Button><Button icon={FileImage} disabled={!!busy || !shown.length} onClick={() => void download('svg')}>{busy === 'svg' ? '만드는 중' : 'SVG 받기'}</Button></div>
        </div>
      </div>
    </section>
  );
}

function Links({ owner }: { owner: string }) {
  const qc = useQueryClient();
  const { data: shares = [] } = useQuery({ queryKey: ['shares'], queryFn: () => api<ShareInfo[]>('/api/shares') });
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [hidePrices, setHide] = useState(true);
  const [showCabinets, setCabs] = useState(true);
  const [statuses, setStatuses] = useState<Status[]>(['owned']);
  const [busy, setBusy] = useState(false);
  const url = (id: string) => `${window.location.origin}/s/${id}`;
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(url(id));
      toast('주소를 복사했습니다');
    } catch {
      toast(url(id));
    }
  };
  const make = async () => {
    const cfg: ShareConfig = { title: title.trim() || (owner.trim() ? `${owner.trim()}의 진열장` : '나의 진열장'), owner: owner.trim(), message: message.trim(), hidePrices, showCabinets, statuses };
    const r = shareInput.safeParse(cfg);
    if (!r.success) return toast(firstIssue(r.error), { tone: 'error' });
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/api/shares', { method: 'POST', json: r.data });
      await qc.invalidateQueries({ queryKey: ['shares'] });
      await copy(id);
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="border-t border-line pt-10">
      <h2 className="text-[20px]">읽기 전용 페이지</h2>
      <p className="mt-1 max-w-[68ch] text-ink2">고칠 수 없는 구경용 화면을 만듭니다. 구매처, 메모, 결제 내역은 어떤 경우에도 나가지 않습니다. 이 서버가 켜져 있고 접속할 수 있는 사람에게만 열리므로, 기본 설정에서는 이 컴퓨터에서만 보입니다.</p>
      <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Field label="페이지 제목">{(p) => <input {...p} className="field" maxLength={60} placeholder={owner.trim() ? `${owner.trim()}의 진열장` : '나의 진열장'} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="소개">{(p) => <textarea {...p} rows={2} className="field" maxLength={200} value={message} onChange={(e) => setMessage(e.target.value)} />}</Field>
          <fieldset><legend className="text-[13px] font-semibold text-ink2">보여 줄 상태</legend><div className="flex flex-wrap gap-x-5">{STATUSES.map((s) => <Checkbox key={s} label={STATUS_LABEL[s]} checked={statuses.includes(s)} onChange={(v) => setStatuses((l) => (v ? [...l, s] : l.filter((x) => x !== s)))} />)}</div></fieldset>
          <div className="flex flex-wrap gap-x-5"><Checkbox label="진열장 배치 보이기" checked={showCabinets} onChange={setCabs} /><Checkbox label="가격 숨기기" checked={hidePrices} onChange={setHide} /></div>
          <Button variant="solid" icon={Link2} disabled={busy} onClick={() => void make()}>페이지 만들고 주소 복사</Button>
        </div>
        <div>
          <h3 className="text-[17px]">만든 페이지</h3>
          {!shares.length && <p className="mt-2 text-ink2">아직 없습니다.</p>}
          <ul className="mt-2 divide-y divide-line border-t border-line">
            {shares.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-2.5">
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.config.title}</p><p className="truncate text-[13.5px] text-ink2">{s.config.statuses.map((x) => STATUS_LABEL[x]).join(', ')}{s.config.hidePrices ? ', 가격 숨김' : ', 가격 보임'}</p></div>
                <IconButton label="주소 복사" icon={Copy} onClick={() => void copy(s.id)} />
                <a href={`/s/${s.id}`} target="_blank" rel="noreferrer" aria-label="새 탭에서 열기" title="새 탭에서 열기" className="grid size-9 place-items-center rounded-ctl text-ink2 hover:bg-sunk"><ExternalLink size={18} aria-hidden /></a>
                <IconButton label="페이지 삭제" icon={Trash2} onClick={async () => { try { await api(`/api/shares/${s.id}`, { method: 'DELETE' }); await qc.invalidateQueries({ queryKey: ['shares'] }); toast('페이지를 삭제했습니다. 이제 주소가 열리지 않습니다'); } catch (e) { toast(errorText(e), { tone: 'error' }); } }} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
