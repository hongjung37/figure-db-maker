'use client';
import { clsx } from 'clsx';
import { CircleAlert, FileUp, TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, errorText } from '@/client/api';
import { useFigures, useRefresh } from '@/client/data';
import { toast } from '@/client/toast';
import { CATEGORY_LABEL, STATUS_LABEL, won, type Category, type Figure, type Status } from '@/lib/domain';
import { compareFigures, type DupInput } from '@/lib/duplicates';
import { autoMap, decodeText, FIELDS, interpretRows, isLegacyCsv, parseCsv, parseJson, photoColumn, type ImportRow, type Mapping } from '@/lib/io';
import { Button, Checkbox, Segmented } from '../ui';

interface Loaded {
  name: string;
  headers: string[];
  rows: Record<string, unknown>[];
  legacy: boolean;
}
const SHOW = 60;

export function ImportPanel() {
  const existing = useFigures();
  const refresh = useRefresh();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Loaded | null>(null);
  const [map, setMap] = useState<Mapping>({});
  const [dupMode, setDupMode] = useState<'skip' | 'all'>('skip');
  const [over, setOver] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(false);
  /** 사진을 받는 중이면 몇 장째인지 */
  const [step, setStep] = useState('');
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  /** 끝났을 때 아직 이 화면인지. 다른 화면으로 갔으면 컬렉션으로 데려가지 않는다 */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  async function load(f?: File | null) {
    if (!f) return;
    setError('');
    setPhotos(false);
    try {
      if (f.size > 20 * 1024 * 1024) throw new Error('20MB 이하의 파일을 골라 주세요.');
      const text = decodeText(await f.arrayBuffer());
      const json = /\.json$/i.test(f.name) || /^\s*[[{]/.test(text);
      let parsed;
      try {
        parsed = json ? parseJson(text) : parseCsv(text);
      } catch (e) {
        throw new Error(json && e instanceof SyntaxError ? 'JSON 형식이 깨져 있습니다. 파일이 중간에 잘리지 않았는지 확인해 주세요.' : errorText(e));
      }
      if (!parsed.rows.length) throw new Error('파일에 가져올 행이 없습니다. 첫 줄에 열 이름이, 그 아래에 피규어가 있어야 합니다.');
      const m = autoMap(parsed.headers);
      setFile({ name: f.name, ...parsed, legacy: isLegacyCsv(parsed.headers) });
      setMap(m);
    } catch (e) {
      setFile(null);
      setError(errorText(e));
    }
  }

  const rows = useMemo(() => (file ? interpretRows(file.rows, map) : []), [file, map]);
  const marked = useMemo(() => {
    // 이미 있는 것뿐 아니라 파일 안에서 되풀이되는 것도 중복으로 본다
    const pool: DupInput[] = existing.filter((f) => f.status !== 'sold');
    return rows.map((r) => {
      if (r.errors.length) return { r, dup: null as DupInput | null };
      const d = r.data as Partial<Figure>;
      const me: DupInput = { id: `row-${r.line}`, name: r.data.name, character: d.character ?? '', series: d.series ?? '', manufacturer: d.manufacturer ?? '', scale: d.scale ?? '', category: d.category ?? 'scale', subtype: d.subtype ?? '', status: d.status ?? 'owned' };
      const hit = me.status === 'sold' ? undefined : pool.find((p) => compareFigures(me, p)?.level === 'same');
      if (!hit) pool.push(me);
      return { r, dup: hit ?? null };
    });
  }, [rows, existing]);
  const bad = marked.filter((m) => m.r.errors.length).length;
  const dups = marked.filter((m) => m.dup).length;
  const picked = marked.filter((m) => !m.r.errors.length && !(m.dup && dupMode === 'skip')).map((m) => m.r);
  const go = picked.map((r) => r.data);
  const withPhoto = picked.filter((r) => r.photoUrl).length;
  const photoCol = file && photoColumn(file.headers);
  const warned = rows.filter((r) => r.warnings.length).length;
  const usedKeys = Object.values(map).filter(Boolean);
  const nameless = file && !usedKeys.includes('name') && !usedKeys.includes('character');

  async function run() {
    setBusy(true);
    setStep('');
    setStopping(false);
    stop.current = false;
    try {
      const { created, ids } = await api<{ created: number; ids: string[] }>('/api/import', { method: 'POST', json: { items: go } });
      const jobs = photos ? picked.flatMap((r, i) => (r.photoUrl ? [{ id: ids[i], url: r.photoUrl }] : [])) : [];
      const total = jobs.length;
      let done = 0;
      let failed = 0;
      if (total) setStep(`사진 0/${total}`);
      // 피규어는 이미 저장됐다. 사진은 네 장씩 받고, 못 받은 것은 건너뛴다. 그만 받기를 누르면 받던 것까지만 받는다.
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let j = jobs.shift(); j; j = stop.current ? undefined : jobs.shift()) {
          await api(`/api/figures/${j.id}/image`, { method: 'POST', json: { url: j.url } }).catch(() => failed++);
          setStep(`사진 ${++done}/${total}`);
        }
      }));
      await refresh();
      const left = [failed && `${failed}장은 주소가 열리지 않아 뺐습니다`, jobs.length && `${jobs.length}장은 받지 않았습니다`].filter(Boolean).join('. ');
      toast(`${created}개를 가져왔습니다${done ? `. 사진은 ${done - failed}장 저장${left ? `, ${left}` : '했습니다'}` : ''}`, failed ? { tone: 'error' } : {});
      if (here.current) router.push(go.length && go.every((d) => d.category === 'goods') ? '/collection?tab=goods' : '/collection');
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
      setBusy(false);
    }
  }

  if (!file)
    return (
      <div className="max-w-[760px]">
        <button type="button" onClick={() => input.current?.click()} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={(e) => (e.preventDefault(), setOver(false), void load(e.dataTransfer.files[0]))} className={clsx('flex w-full flex-col items-center gap-2 rounded-ctl border-2 border-dashed px-6 py-14 transition-colors', over ? 'border-mark bg-marksoft' : 'border-line2 hover:border-ink3 hover:bg-raise')}>
          <FileUp size={30} strokeWidth={1.6} className="text-ink3" aria-hidden />
          <span className="text-[17px] font-semibold">CSV 또는 JSON 파일 고르기</span>
          <span className="text-[14px] text-ink2">여기로 끌어다 놓아도 됩니다</span>
        </button>
        <input ref={input} type="file" accept=".csv,.json,.tsv,.txt,text/csv,application/json" hidden onChange={(e) => (void load(e.target.files?.[0]), (e.target.value = ''))} />
        {error && <p role="alert" className="mt-4 flex items-center gap-2 font-semibold text-red"><CircleAlert size={17} aria-hidden />{error}</p>}
        <ul className="mt-6 space-y-1.5 text-[14.5px] text-ink2">
          <li>기존 Figure-DB에서 받은 CSV와 JSON은 열을 자동으로 맞춥니다.</li>
          <li>엑셀에서 저장한 한글 CSV(CP949)도 읽습니다.</li>
          <li>저장하기 전에 어떻게 들어갈지 먼저 보여 드립니다.</li>
        </ul>
      </div>
    );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-[21px]">{file.name}</h2>
        <span className="num text-ink2">{file.rows.length}행</span>
        {file.legacy && <span className="rounded-[3px] bg-marksoft px-2 py-0.5 text-[13px] font-semibold text-accent">기존 Figure-DB 형식</span>}
        <Button size="sm" disabled={busy} onClick={() => setFile(null)}>다른 파일 고르기</Button>
      </div>

      <section>
        <h3 className="text-[17px]">열 맞추기</h3>
        <p className="text-[14.5px] text-ink2">왼쪽이 파일의 열, 오른쪽이 들어갈 자리입니다.</p>
        <ul className="mt-3 grid gap-x-10 sm:grid-cols-2 xl:grid-cols-3">
          {file.headers.filter((h) => h !== photoCol).map((h) => {
            const sample = file.rows.map((r) => r[h]).find((v) => v != null && String(v).trim() !== '');
            return (
              <li key={h} className="grid grid-cols-[minmax(0,1fr)_150px] items-center gap-3 border-b border-line py-2">
                <span className="min-w-0"><span className="block truncate text-[14.5px] font-semibold">{h}</span><span className="block truncate text-[12.5px] text-ink3">{sample == null ? '비어 있음' : String(sample)}</span></span>
                <select aria-label={`${h} 열이 들어갈 자리`} className={clsx('field', !map[h] && 'text-ink3')} value={map[h] ?? ''} onChange={(e) => {
                  const v = (e.target.value || null) as Mapping[string];
                  // 한 자리에는 한 열만
                  setMap((m) => ({ ...Object.fromEntries(Object.entries(m).map(([k, x]) => [k, x === v ? null : x])), [h]: v }));
                }}>
                  <option value="">가져오지 않음</option>
                  {FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
        {withPhoto > 0 && (
          <div className="mt-4">
            <Checkbox label={`외부 사진 ${withPhoto}장을 내려받아 대표 사진으로 저장`} checked={photos} onChange={setPhotos} />
            <p className="text-[13.5px] text-ink2">&ldquo;{photoCol}&rdquo; 열의 주소로 접속합니다. 끄면 사진 없이 가져옵니다.</p>
          </div>
        )}
        {nameless && <p role="alert" className="mt-3 font-semibold text-red">제품명이나 캐릭터 중 하나는 맞춰야 합니다.</p>}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h3 className="text-[17px]">미리보기</h3>
            <p className="num text-[14.5px] text-ink2">
              {go.length}개를 가져옵니다.{bad > 0 && <b className="text-red"> {bad}개는 이름이 없거나 값이 잘못되어 뺍니다.</b>}{warned > 0 && <b className="text-amber"> {warned}개는 일부 값을 바꿔 넣습니다.</b>}
            </p>
          </div>
          {dups > 0 && <div className="flex flex-wrap items-center gap-3"><span className="num text-[14.5px] font-semibold text-amber">중복 {dups}개</span><Segmented label="중복 처리" value={dupMode} onChange={setDupMode} options={[{ value: 'skip', label: '건너뛰기' }, { value: 'all', label: '그래도 추가' }]} /></div>}
        </div>
        <div className="mt-3 max-h-[460px] overflow-auto border-y border-line2 bg-raise">
          <table className="w-full min-w-[860px] text-left text-[14px]">
            <thead className="sticky top-0 bg-raise text-[13px] text-ink2 shadow-[0_1px_0_var(--line2)]"><tr>{['행', '제품명', '작품', '분류', '상태', '구매가', '구매일', '확인할 점'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{marked.slice(0, SHOW).map(({ r, dup }) => <PreviewRow key={r.line} r={r} dup={dup} skip={!!dup && dupMode === 'skip'} />)}</tbody>
          </table>
        </div>
        {marked.length > SHOW && <p className="num mt-2 text-[13.5px] text-ink2">앞의 {SHOW}행만 보여 줍니다. 나머지 {marked.length - SHOW}행도 같은 방식으로 들어갑니다.</p>}
      </section>
      <div className="flex justify-end gap-2">
        {/* 피규어를 저장한 뒤에는 취소할 수 없고, 남은 사진만 그만 받을 수 있다 */}
        {busy && step ? <Button disabled={stopping} onClick={() => { stop.current = true; setStopping(true); }}>{stopping ? '멈추는 중' : '사진 그만 받기'}</Button> : <Button disabled={busy} onClick={() => setFile(null)}>취소</Button>}
        <Button variant="solid" disabled={busy || !go.length} onClick={() => void run()}>{busy ? step || '가져오는 중' : `${go.length}개 가져오기`}</Button>
      </div>
    </div>
  );
}

function PreviewRow({ r, dup, skip }: { r: ImportRow; dup: DupInput | null; skip: boolean }) {
  const d = r.data as Partial<Figure> & { name: string };
  const notes = [...r.errors.map((t) => ({ t, tone: 'text-red' })), ...(dup ? [{ t: `이미 있음: ${dup.name}${skip ? ' (건너뜀)' : ''}`, tone: 'text-amber' }] : []), ...r.warnings.map((t) => ({ t, tone: 'text-amber' }))];
  return (
    <tr className={clsx('num border-b border-line align-top', (skip || r.errors.length > 0) && 'text-ink3')}>
      <td className="px-3 py-2">{r.line}</td>
      <td className="px-3 py-2 font-semibold">{d.name || '—'}{d.character && d.character !== d.name && <span className="block text-[13px] font-normal text-ink2">{d.character}</span>}</td>
      <td className="px-3 py-2">{d.series || '—'}</td>
      <td className="px-3 py-2">{d.category ? CATEGORY_LABEL[d.category as Category] : '스케일 피규어'}{(d.subtype || (d.quantity ?? 1) > 1) && <span className="block text-[13px] text-ink2">{[d.subtype, (d.quantity ?? 1) > 1 && `${d.quantity}개`].filter(Boolean).join(', ')}</span>}</td>
      <td className="px-3 py-2">{STATUS_LABEL[(d.status ?? 'owned') as Status]}</td>
      <td className="whitespace-nowrap px-3 py-2">{won(d.price)}</td>
      <td className="whitespace-nowrap px-3 py-2">{d.purchaseDate ?? '—'}</td>
      <td className="px-3 py-2 text-[13px]">{notes.map((x, i) => <span key={i} className={clsx('flex items-start gap-1 font-semibold', x.tone)}><TriangleAlert size={13} className="mt-1 shrink-0" aria-hidden />{x.t}</span>)}</td>
    </tr>
  );
}
