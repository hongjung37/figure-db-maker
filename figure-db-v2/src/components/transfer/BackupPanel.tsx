'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { CircleAlert, Download, FileArchive, History, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorText } from '@/client/api';
import { flushSaves } from '@/client/autosave';
import { useRefresh } from '@/client/data';
import { toast } from '@/client/toast';
import type { BackupInfo, BackupReview, GroupDiff, SavedBackup } from '@/lib/backup';
import { Button, IconButton, Modal } from '../ui';

const GROUP: Record<GroupDiff['key'], { name: string; unit: string }> = { figures: { name: '피규어', unit: '개' }, cabinets: { name: '진열장과 배치', unit: '개' }, scenes: { name: '사진 스캔', unit: '장' }, shares: { name: '공유 페이지', unit: '개' } };
const bytes = (n: number) => (n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))}KB` : n < 1024 ** 3 ? `${(n / 1024 ** 2).toFixed(1)}MB` : `${(n / 1024 ** 3).toFixed(1)}GB`);
const moment = (iso: string) => new Date(iso).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function BackupPanel() {
  const qc = useQueryClient();
  const refresh = useRefresh();
  const { data: info, error: infoError } = useQuery({ queryKey: ['backup'], queryFn: () => api<BackupInfo>('/api/backup'), staleTime: 0 });
  const input = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<BackupReview | null>(null);
  const [busy, setBusy] = useState<'' | 'check' | 'restore'>('');
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [doomed, setDoomed] = useState<SavedBackup | null>(null);

  async function inspect(from: File | SavedBackup) {
    setError('');
    setBusy('check');
    try {
      const file = from instanceof File;
      setReview(await api<BackupReview>(`/api/backup/inspect${file ? '' : `?saved=${encodeURIComponent(from.name)}`}`, { method: 'POST', ...(file ? { body: from, headers: { 'Content-Type': 'application/zip' } } : {}) }));
      window.scrollTo({ top: 0 });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy('');
    }
  }
  const cancel = () => {
    if (review) void api(`/api/backup/restore/${review.token}`, { method: 'DELETE' }).catch(() => {});
    setReview(null);
  };
  async function restore(r: BackupReview) {
    setBusy('restore');
    try {
      // 방금 떠난 화면의 저장이 복원한 뒤에 도착하면 안 된다
      await flushSaves();
      await api(`/api/backup/restore/${r.token}`, { method: 'POST', json: { fingerprint: r.fingerprint } });
      setReview(null);
      await refresh();
      await qc.invalidateQueries();
      toast('복원했습니다. 바로 전 상태는 아래 저장본에 있습니다');
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
      // 그 사이 데이터가 바뀌었다면 바뀐 상태와 다시 견준 결과를 보여 준다
      setReview(await api<BackupReview>(`/api/backup/restore/${r.token}`).catch(() => null));
    } finally {
      setBusy('');
    }
  }
  async function drop(s: SavedBackup) {
    try {
      await api(`/api/backup/saved/${encodeURIComponent(s.name)}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: ['backup'] });
      toast('저장본을 지웠습니다');
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    }
    setDoomed(null);
  }

  if (review) return <Review review={review} busy={busy === 'restore'} onCancel={cancel} onRestore={() => void restore(review)} />;
  return (
    <div className="max-w-[860px] space-y-10">
      <section>
        <h2 className="text-[21px]">백업</h2>
        <p className="mt-1 text-ink2">피규어와 결제 내역, 진열장과 배치, 사진과 박스, 공유 페이지, 설정을 zip 하나에 담습니다.</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-line2 py-4">
          <p className="num min-w-0 flex-1 basis-72 font-semibold" role="status">{info ? `피규어 ${info.figures}개, 진열장 ${info.cabinets}개, 사진 파일 ${info.photos}개 (${bytes(info.bytes)})` : infoError ? errorText(infoError) : '세는 중'}</p>
          <a href="/api/backup/file" download className="inline-flex min-h-[38px] items-center gap-1.5 rounded-ctl bg-btn px-3.5 text-[14px] font-semibold text-btnink hover:opacity-88"><Download size={17} aria-hidden />백업 받기</a>
        </div>
        {!!info?.missing && <p className="num mt-2 flex items-start gap-1.5 text-[14px] font-semibold text-amber"><CircleAlert size={16} className="mt-[3px] shrink-0" aria-hidden />사진 파일 {info.missing}개는 이미 폴더에 없어 담지 못합니다</p>}
      </section>

      <section>
        <h2 className="text-[21px]">복원</h2>
        <p className="mt-1 text-ink2">무엇이 바뀌는지 먼저 보여 드립니다. 확인하기 전에는 아무것도 바뀌지 않습니다.</p>
        <button type="button" disabled={!!busy} onClick={() => input.current?.click()} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !busy) void inspect(f); }} className={clsx('mt-4 flex w-full flex-col items-center gap-2 rounded-ctl border-2 border-dashed px-6 py-10 transition-colors', over ? 'border-glassmark bg-glasssoft' : 'border-line2 enabled:hover:border-ink3 enabled:hover:bg-panel')}>
          <FileArchive size={30} strokeWidth={1.6} className="text-ink3" aria-hidden />
          <span className="text-[17px] font-semibold">{busy ? '백업을 끝까지 읽어 확인하는 중' : '백업 zip 고르기'}</span>
          <span className="text-[14px] text-ink2">{busy ? '사진이 많으면 조금 걸립니다' : '여기로 끌어다 놓아도 됩니다'}</span>
        </button>
        <input ref={input} type="file" aria-label="백업 zip" accept=".zip,application/zip" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void inspect(f); e.target.value = ''; }} />
        {error && <p role="alert" className="mt-4 flex items-start gap-2 font-semibold text-red"><CircleAlert size={17} className="mt-1 shrink-0" aria-hidden />{error}</p>}
      </section>

      {!!info?.saved.length && (
        <section>
          <h2 className="text-[21px]">복원 직전 저장본</h2>
          <p className="mt-1 text-ink2">복원할 때마다 바로 전 상태를 <code className="rounded-[3px] bg-sunk px-1.5 py-0.5 text-[13px]">data/backups</code> 폴더에 저장합니다. 저절로 지워지지 않습니다.</p>
          <ul className="mt-3 divide-y divide-line border-y border-line2">
            {info.saved.map((s) => (
              <li key={s.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <p className="num min-w-0 flex-1 basis-56"><span className="font-semibold">{moment(s.at)}</span> <span className="text-ink2">{bytes(s.bytes)}</span></p>
                <Button size="sm" icon={History} disabled={!!busy} onClick={() => void inspect(s)}>이때로 되돌리기</Button>
                <IconButton label={`${moment(s.at)} 저장본 지우기`} icon={Trash2} disabled={!!busy} onClick={() => setDoomed(s)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <Modal open={!!doomed} onClose={() => setDoomed(null)} title="저장본 지우기" width={440} footer={<><Button onClick={() => setDoomed(null)}>그대로 두기</Button><Button variant="danger" onClick={() => doomed && void drop(doomed)}>저장본 지우기</Button></>}>
        <p className="p-5">{doomed && moment(doomed.at)}에 저장한 상태를 지웁니다. 지우면 그때로 되돌릴 수 없습니다.</p>
      </Modal>
    </div>
  );
}

function Review({ review: r, busy, onCancel, onRestore }: { review: BackupReview; busy: boolean; onCancel: () => void; onRestore: () => void }) {
  const lost = r.diff.groups.filter((g) => g.removed.length).map((g) => `${GROUP[g.key].name} ${g.removed.length}${GROUP[g.key].unit}`);
  const nothing = r.diff.same && !r.photos.added;
  return (
    <div className="max-w-[860px]">
      <h2 className="text-[21px]">복원하면 이렇게 바뀝니다</h2>
      <p className="mt-1 text-ink2">{moment(r.createdAt)}에 만든 백업입니다. 지금 데이터에 합치지 않고 통째로 바꿉니다.</p>
      {nothing ? (
        <p role="status" className="mt-5 border-y border-line2 py-4 font-semibold">지금 상태와 똑같습니다. 복원할 것이 없습니다.</p>
      ) : (
        <>
          {lost.length > 0 && <p role="alert" className="num mt-5 flex items-start gap-2 rounded-ctl bg-redsoft px-3.5 py-3 font-semibold text-red"><CircleAlert size={18} className="mt-[3px] shrink-0" aria-hidden />백업에 없는 {lost.join(', ')}가 사라집니다</p>}
          <ul className="mt-5 divide-y divide-line border-y border-line2">
            {r.diff.groups.map((g) => <Group key={g.key} g={g} />)}
            {r.diff.settings.length > 0 && <li className="py-3.5"><h3 className="text-[17px]">설정</h3><p className="text-[14.5px] text-ink2">{r.diff.settings.join(', ')} 바뀜</p></li>}
            <li className="py-3.5"><h3 className="text-[17px]">사진 파일</h3><p className="num text-[14.5px] text-ink2">{r.photos.added ? `${r.photos.added}개를 새로 넣습니다` : '모두 이미 있습니다'}{r.missing > 0 && <b className="text-amber"> 백업할 때부터 없던 {r.missing}개는 비어 보입니다</b>}</p></li>
          </ul>
          <p className="mt-4 text-[14px] text-ink2">바꾸기 직전 상태를 먼저 저장하므로 나중에 되돌릴 수 있습니다. 도중에 실패하면 지금 데이터가 그대로 남습니다.</p>
        </>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button disabled={busy} onClick={onCancel}>{nothing ? '돌아가기' : '그만두기'}</Button>
        {!nothing && <Button variant={lost.length ? 'danger' : 'solid'} disabled={busy} onClick={onRestore}>{busy ? '복원하는 중' : '이대로 복원'}</Button>}
      </div>
    </div>
  );
}

function Group({ g }: { g: GroupDiff }) {
  const { name, unit } = GROUP[g.key];
  const same = !g.removed.length && !g.added.length && !g.changed.length;
  return (
    <li className="py-3.5" data-group={g.key}>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-[17px]">{name}</h3>
        <p className="num text-[14.5px] text-ink2">{same ? `${g.after}${unit}, 그대로` : `지금 ${g.before}${unit}, 복원 뒤 ${g.after}${unit}`}</p>
      </div>
      {!same && (
        <div className="mt-1.5 space-y-1">
          <Names title="사라짐" tone="text-red" list={g.removed} unit={unit} />
          <Names title="생김" tone="text-glass" list={g.added} unit={unit} />
          <Names title="바뀜" tone="text-amber" list={g.changed.map((c) => `${c.name} (${c.what.join(', ')})`)} unit={unit} />
        </div>
      )}
    </li>
  );
}

const FEW = 5;
function Names({ title, tone, list, unit }: { title: string; tone: string; list: string[]; unit: string }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  return (
    <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 text-[14.5px]">
      <p className={clsx('num font-semibold', tone)}>{title} {list.length}{unit}</p>
      <ul className="min-w-0">
        {(all ? list : list.slice(0, FEW)).map((n, i) => <li key={i} className="break-words">{n}</li>)}
        {list.length > FEW && <li><button type="button" className="num font-semibold text-ink2 underline underline-offset-2 hover:text-ink" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '접기' : `나머지 ${list.length - FEW}${unit} 보기`}</button></li>}
      </ul>
    </div>
  );
}
