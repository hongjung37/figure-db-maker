'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { CircleAlert, CircleCheck, Download, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, errorText } from '@/client/api';
import { useCabinets, useFigures, useRefresh, useSaveSettings, useScenes } from '@/client/data';
import { toast } from '@/client/toast';
import { STATUS_LABEL, STATUSES, type Status } from '@/lib/domain';
import { josa } from '@/lib/text';
import type { ProviderSlot } from '@/lib/validate';
import { Button, Checkbox, Modal, Segmented } from '../ui';
import { BackupPanel } from './BackupPanel';
import { ImportPanel } from './ImportPanel';

export type DataTab = 'export' | 'import' | 'backup' | 'connect' | 'sample';

export function DataPage({ initial }: { initial: DataTab }) {
  const [tab, setTab] = useState(initial);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-[28px] font-extrabold">데이터</h1>
        <div className="max-w-full overflow-x-auto">
          <Segmented label="데이터 작업" value={tab} onChange={(t) => { setTab(t); window.history.replaceState(null, '', `/transfer?tab=${t}`); }} options={[{ value: 'export', label: '내보내기' }, { value: 'import', label: '가져오기' }, { value: 'backup', label: '백업' }, { value: 'connect', label: '연동' }, { value: 'sample', label: '샘플' }]} />
        </div>
      </div>
      <div className="mt-8">{tab === 'export' ? <Export /> : tab === 'import' ? <ImportPanel /> : tab === 'backup' ? <BackupPanel /> : tab === 'connect' ? <Connect /> : <Sample />}</div>
    </div>
  );
}

const FORMATS = [
  { f: 'csv', name: 'CSV', text: '엑셀과 구글 시트에서 바로 열립니다. 크기, 추정가, 평점까지 모든 칸이 들어갑니다.' },
  { f: 'legacy', name: '기존 Figure-DB CSV', text: '이전 버전과 같은 13개 열(유형, 대분류, 종류…)입니다. 대분류와 구매연도는 Notion GOODS LIST의 선택지에 맞춥니다. 그쪽에 없는 종류와 위시 상태는 그대로 적습니다.' },
  { f: 'json', name: 'JSON', text: '예약금·잔금 내역까지 모든 칸이 들어갑니다. 사진과 진열 배치는 들어가지 않습니다.' },
  { f: 'md', name: 'Markdown', text: '블로그나 깃허브에 붙여 넣기 좋은 표입니다.' },
  { f: 'notion', name: 'Notion 스키마', text: 'Notion API가 받는 데이터베이스 속성과 페이지 목록입니다. 파일로만 만들고 전송하지 않습니다.' },
];

function Export() {
  const figures = useFigures();
  const [statuses, setStatuses] = useState<Status[]>([...STATUSES]);
  const n = figures.filter((f) => statuses.includes(f.status)).length;
  return (
    <div className="max-w-[860px]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        {STATUSES.map((s) => <Checkbox key={s} label={`${STATUS_LABEL[s]} ${figures.filter((f) => f.status === s).length}`} checked={statuses.includes(s)} onChange={(v) => setStatuses((l) => (v ? STATUSES.filter((x) => l.includes(x) || x === s) : l.filter((x) => x !== s)))} />)}
        <span className="num ml-auto text-[14px] text-ink2">{n}개를 내보냅니다</span>
      </div>
      <ul className="mt-3 divide-y divide-line border-y border-line2">
        {FORMATS.map((x) => (
          <li key={x.f} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
            <div className="min-w-0 flex-1 basis-72"><h2 className="text-[18px]">{x.name}</h2><p className="text-[14.5px] text-ink2">{x.text}</p></div>
            {n ? <a href={`/api/export?format=${x.f}&status=${statuses.join(',')}`} download className="inline-flex min-h-[38px] items-center gap-1.5 rounded-ctl border border-line2 bg-raise px-3.5 text-[14px] font-semibold hover:border-ink3"><Download size={17} aria-hidden />받기</a> : <Button icon={Download} disabled>받기</Button>}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[14px] text-ink2">사진과 배치까지 통째로 옮기거나 보관하려면 위의 백업 탭을 쓰세요.</p>
    </div>
  );
}

const SLOTS: Record<string, { title: string; text: string; real: string }> = {
  vision: { title: '피규어 탐지', text: '사진 스캔의 자동 탐지가 쓸 탐지기입니다.', real: '' },
  matting: { title: '배경 지우기', text: '박스를 "배경 지우고 저장"할 때 씁니다.', real: '' },
  identify: { title: '사진으로 제품 찾기', text: '연결하지 않은 박스에 찾기 버튼이 생깁니다. 버튼을 누를 때만 그 박스 하나를 잘라 외부 회사로 보냅니다.', real: '' },
  photos: { title: '내가 찍은 사진', text: '피규어를 고르면 그 피규어로 찍은 사진이 옆에 나오고, 컬렉션에서 아직 안 찍은 것만 골라 볼 수 있습니다.', real: '' },
  search: { title: '제품 찾기', text: '피규어를 추가할 때 이름으로 정보를 채웁니다. 지금은 지어낸 제품 24개가 든 데모 카탈로그입니다.', real: '직접 만든 카탈로그' },
  sync: { title: 'Notion 내보내기', text: '전송할 내용을 파일로 만들어 보여 주기만 합니다.', real: 'Notion API' },
};
/** 다른 서버를 못 쓸 때 무슨 일이 생기는지 */
const FALLBACK: Record<ProviderSlot, string> = { vision: '이대로 탐지하면 로컬 윤곽 분석으로 대신 찾습니다', matting: '이대로 저장하면 로컬 방식으로 대신 지웁니다', identify: '지금은 찾을 수 없습니다', photos: '그동안 사진 칸은 한 줄로 접힙니다. 사진장 폴더의 start.bat으로 켤 수 있습니다' };
const PICKED: Record<ProviderSlot, string> = { vision: '자동 탐지에', matting: '배경 지우기에', identify: '사진으로 제품 찾기에', photos: '내가 찍은 사진에' };
/** 기본값이 없는 자리에서 끄는 칸 */
const off = (about: string): Option => ({ id: '', name: '쓰지 않음', about, remote: false });
const OFF: Partial<Record<ProviderSlot, Option>> = { identify: off('사진을 밖으로 보내지 않습니다.'), photos: off('사진 칸이 나오지 않습니다.') };
interface Option {
  id: string;
  name: string;
  about: string;
  remote: boolean;
}
interface Slot {
  slot: string;
  id: string;
  name: string;
  options?: Option[];
}
const Code = ({ children }: { children: string }) => <code className="rounded-[3px] bg-sunk px-1.5 py-0.5 text-[13px]">{children}</code>;

function Connect() {
  const { data = [] } = useQuery({ queryKey: ['providers'], queryFn: () => api<Slot[]>('/api/providers') });
  return (
    <div className="max-w-[860px]">
      <p className="max-w-[66ch] text-ink2">처음 상태로는 모두 이 컴퓨터 안에서만 돌고 인터넷에 아무것도 보내지 않습니다. 사진이 밖으로 나가는 것은 &ldquo;사진으로 제품 찾기&rdquo;를 켰을 때뿐입니다. 다른 서비스를 붙이는 방법은 <Code>docs/PROVIDERS.md</Code>에 있습니다.</p>
      <div className="mt-5 divide-y divide-line border-y border-line2">
        {data.filter((p) => p.options).map((p) => <Picker key={p.slot} slot={p.slot as ProviderSlot} current={p.id} options={[OFF[p.slot as ProviderSlot] ?? [], p.options!].flat()} />)}
        {data.filter((p) => !p.options).map((p) => {
          const s = SLOTS[p.slot];
          return (
            <div key={p.slot} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-[1fr_240px]">
              <div><h2 className="text-[18px]">{s.title}</h2><p className="text-[14.5px] text-ink2">{s.text}</p></div>
              <dl className="text-[14px]"><dt className="text-ink3">지금 쓰는 것</dt><dd className="font-semibold">{p.name}</dd><dt className="mt-1 text-ink3">붙일 수 있는 것</dt><dd>{s.real}</dd></dl>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Picker({ slot, current, options }: { slot: ProviderSlot; current: string; options: Option[] }) {
  const qc = useQueryClient();
  const save = useSaveSettings();
  const [busy, setBusy] = useState(false);
  const pick = async (o: Option) => {
    setBusy(true);
    try {
      await save({ [slot]: o.id });
      await qc.invalidateQueries({ queryKey: ['providers'] });
      if (slot === 'photos') qc.removeQueries({ queryKey: ['photos'] });
      toast(o.id ? `${PICKED[slot]} ${josa(o.name, '을/를')} 씁니다` : `${josa(SLOTS[slot].title, '을/를')} 껐습니다`, { key: 'provider' });
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset disabled={busy} className="min-w-0 py-4">
      <legend className="contents"><h2 className="text-[18px]">{SLOTS[slot].title}</h2></legend>
      <p className="text-[14.5px] text-ink2">{SLOTS[slot].text}</p>
      <div className="mt-3 space-y-1">
        {options.map((o) => (
          <div key={o.id} className={clsx('rounded-ctl px-3 py-2.5', o.id === current ? 'bg-marksoft' : 'hover:bg-sunk')}>
            <label className="flex cursor-pointer items-start gap-3">
              <input type="radio" name={slot} className="mt-1 size-[18px] shrink-0 accent-[var(--mark)]" checked={o.id === current} onChange={() => void pick(o)} />
              <span className="min-w-0"><span className="block font-semibold">{o.name}</span><span className="block text-[14px] text-ink2">{o.about}</span></span>
            </label>
            {o.remote && (o.id === current || slot === 'vision') && <RemoteStatus slot={slot} id={o.id} />}
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function RemoteStatus({ slot, id }: { slot: ProviderSlot; id: string }) {
  const { data, isFetching, error, refetch } = useQuery({ queryKey: ['provider-status', slot, id], queryFn: () => api<{ ok: boolean; reason?: string; start?: boolean }>(`/api/providers/${slot}/${id}`), staleTime: 0, retry: false });
  const text = isFetching ? '확인하는 중' : error ? errorText(error) : data?.ok ? '연결할 수 있습니다' : `${data?.reason}. ${FALLBACK[slot]}`;
  const Icon = data?.ok ? CircleCheck : CircleAlert;
  return (
    <div className="mt-2 pl-[30px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className={clsx('flex items-start gap-1.5 text-[14px] font-semibold', isFetching ? 'text-ink2' : data?.ok ? 'text-accent' : 'text-amber')}>
          {!isFetching && <Icon size={16} className="mt-[3px] shrink-0" aria-hidden />}{text}
        </p>
        <Button size="sm" icon={RefreshCw} disabled={isFetching} onClick={() => void refetch()}>다시 확인</Button>
      </div>
      {!isFetching && data && data.start && (
        <div className="mt-2 text-[14px] text-ink2">
          <p>v1 폴더(figure-DB)에서 터미널을 열고 켭니다. 처음 찾을 때는 모델을 불러오느라 오래 걸립니다.</p>
          <pre className="mt-1.5 overflow-x-auto rounded-[3px] bg-sunk px-2.5 py-2 text-[13px] text-ink">{'.\\.venv\\Scripts\\uvicorn.exe backend.app.main:app --host 127.0.0.1 --port 8000'}</pre>
        </div>
      )}
    </div>
  );
}

function Sample() {
  const figures = useFigures();
  const cabinets = useCabinets();
  const scenes = useScenes();
  const refresh = useRefresh();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = { f: figures.filter((f) => f.isSample).length, c: cabinets.filter((c) => c.isSample).length, s: scenes.filter((s) => s.isSample).length };
  const any = n.f + n.c + n.s > 0;
  const run = async (action: 'clear' | 'restore') => {
    setBusy(true);
    try {
      await api('/api/sample', { method: 'POST', json: { action } });
      await refresh();
      toast(action === 'clear' ? '샘플을 지웠습니다. 이제 내 컬렉션으로 채워 보세요' : '샘플을 넣었습니다');
      setAsk(false);
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-[640px]">
      <h2 className="text-[21px]">샘플 데이터</h2>
      <p className="mt-1.5 text-ink2">처음 켰을 때 들어 있던 피규어, 진열장, 사진입니다. 등장하는 작품과 제조사는 모두 지어낸 것입니다. 지워도 직접 추가한 데이터는 그대로 남습니다.</p>
      <p className="num mt-4 font-semibold">{any ? `피규어 ${n.f}개, 진열장 ${n.c}개, 사진 ${n.s}장이 들어 있습니다` : '들어 있는 샘플이 없습니다'}</p>
      <div className="mt-4 flex gap-2">{n.f > 0 || any ? <Button variant="danger" icon={Trash2} onClick={() => setAsk(true)}>샘플 지우고 시작하기</Button> : <Button icon={RotateCcw} disabled={busy} onClick={() => void run('restore')}>샘플 다시 넣기</Button>}</div>
      <Modal open={ask} onClose={() => setAsk(false)} title="샘플 지우기" width={440} footer={<><Button onClick={() => setAsk(false)}>그대로 두기</Button><Button variant="danger" disabled={busy} onClick={() => void run('clear')}>샘플 지우기</Button></>}>
        <p className="p-5">샘플 피규어 {n.f}개, 진열장 {n.c}개, 사진 {n.s}장을 지웁니다. 샘플을 고쳐 쓴 내용도 함께 지워집니다. 샘플은 이 화면에서 언제든 다시 넣을 수 있습니다.</p>
      </Modal>
    </div>
  );
}
