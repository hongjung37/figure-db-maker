'use client';
import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { api, errorText } from '@/client/api';
import { useFigures, useRefresh } from '@/client/data';
import { toast } from '@/client/toast';
import { FINISH_LABEL, FINISHES, uid, type Cabinet, type Finish } from '@/lib/domain';
import { josa } from '@/lib/text';
import { cabinetInput, firstIssue } from '@/lib/validate';
import { CabinetView } from '../CabinetView';
import { Button, Field, IconButton, Modal, Segmented } from '../ui';

const PRESETS: { label: string; width: string; depth: string; tiers: number[] }[] = [
  { label: '유리장 (폭 43)', width: '40', depth: '33', tiers: [37, 37, 37, 37] },
  { label: '넓은 장식장 (폭 80)', width: '76', depth: '28', tiers: [35, 35, 35] },
  { label: '3단 공간박스', width: '37', depth: '26', tiers: [27, 27, 27] },
  { label: '책상 위 미니장', width: '48', depth: '18', tiers: [14, 14] },
];

export function CabinetDialog({ cabinet, onClose, onSaved }: { cabinet?: Cabinet; onClose: () => void; onSaved: (c: Cabinet | null) => void }) {
  const refresh = useRefresh();
  const figures = useFigures();
  const [name, setName] = useState(cabinet?.name ?? '');
  const [width, setWidth] = useState(String(cabinet?.width ?? 80));
  const [depth, setDepth] = useState(String(cabinet?.depth ?? 30));
  const [finish, setFinish] = useState<Finish>(cabinet?.finish ?? 'glass');
  const [tiers, setTiers] = useState(() => (cabinet?.tiers ?? [30, 30, 20].map((h) => ({ id: uid(), height: h, cells: 1 }))).map((t) => ({ id: t.id, height: String(t.height), cells: t.cells })));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  const draft = { name: name.trim() || (cabinet ? '' : '새 진열장'), width: Number(width), depth: Number(depth), finish, tiers: tiers.map((t) => ({ ...t, height: Number(t.height) })) };
  const ok = cabinetInput.safeParse(draft);
  const lost = cabinet ? cabinet.placements.filter((p) => !tiers.some((t) => t.id === p.tierId)).length : 0;
  const upTier = (i: number, v: Partial<(typeof tiers)[number]>) => setTiers((l) => l.map((t, k) => (k === i ? { ...t, ...v } : t)));
  const move = (i: number, d: number) => setTiers((l) => {
    const n = [...l];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n;
  });
  async function save() {
    if (!ok.success) return setError(firstIssue(ok.error));
    setBusy(true);
    try {
      const c = await api<Cabinet>(cabinet ? `/api/cabinets/${cabinet.id}` : '/api/cabinets', { method: cabinet ? 'PUT' : 'POST', json: ok.data });
      await refresh();
      onSaved(c);
      onClose();
      toast(cabinet ? '진열장을 고쳤습니다' : `${josa(c.name, '을/를')} 만들었습니다`, { key: 'arrange' });
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  const preview: Cabinet | null = ok.success ? { id: 'preview', isSample: false, ...ok.data, placements: cabinet?.placements ?? [] } : null;
  return (
    <Modal open onClose={onClose} title={cabinet ? '진열장 크기와 층' : '새 진열장'} width={880} footer={asking ? (
      <>
        <span className="mr-auto text-[14px] font-semibold">진열장을 삭제하면 놓은 피규어 {cabinet?.placements.length ?? 0}개는 미배치로 돌아갑니다</span>
        <Button onClick={() => setAsking(false)}>그대로 두기</Button>
        <Button variant="danger" onClick={async () => {
          try {
            await api(`/api/cabinets/${cabinet!.id}`, { method: 'DELETE' });
            await refresh();
            onSaved(null);
            onClose();
            toast('진열장을 삭제했습니다');
          } catch (e) {
            setError(errorText(e));
          }
        }}>진열장 삭제</Button>
      </>
    ) : (
      <>
        {cabinet && <Button variant="ghost" icon={Trash2} className="mr-auto" onClick={() => setAsking(true)}>삭제</Button>}
        {(error || (!ok.success && firstIssue(ok.error))) && <span className="text-[14px] font-semibold text-red">{error || (!ok.success && firstIssue(ok.error))}</span>}
        <Button onClick={onClose}>취소</Button>
        <Button variant="solid" disabled={busy || !ok.success} onClick={save}>{cabinet ? '저장' : '만들기'}</Button>
      </>
    )}>
      <div className="grid gap-8 p-5 md:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-5">
          {!cabinet && (
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-ink2">자주 쓰는 크기</p>
              <div className="flex flex-wrap gap-2">{PRESETS.map((p) => <Button key={p.label} size="sm" onClick={() => { setWidth(p.width); setDepth(p.depth); setTiers(p.tiers.map((h) => ({ id: uid(), height: String(h), cells: 1 }))); }}>{p.label}</Button>)}</div>
            </div>
          )}
          <Field label="이름">{(p) => <input {...p} className="field" placeholder="거실 유리장" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="안쪽 가로 (cm)">{(p) => <input {...p} inputMode="decimal" className="field num" value={width} onChange={(e) => (setWidth(e.target.value), setError(''))} />}</Field>
            <Field label="안쪽 깊이 (cm)">{(p) => <input {...p} inputMode="decimal" className="field num" value={depth} onChange={(e) => (setDepth(e.target.value), setError(''))} />}</Field>
          </div>
          <div><p className="mb-1.5 text-[13px] font-semibold text-ink2">재질</p><Segmented label="재질" value={finish} onChange={setFinish} options={FINISHES.map((f) => ({ value: f, label: FINISH_LABEL[f] }))} /></div>
          <div>
            <div className="mb-1 flex items-center justify-between"><p className="text-[13px] font-semibold text-ink2">층 (위에서부터)</p><Button size="sm" icon={Plus} disabled={tiers.length >= 12} onClick={() => setTiers((l) => [...l, { id: uid(), height: l[l.length - 1]?.height ?? '30', cells: 1 }])}>층 추가</Button></div>
            <ul className="divide-y divide-line border-y border-line">
              {tiers.map((t, i) => (
                <li key={t.id} className="flex items-center gap-2 py-2">
                  <span className="num w-9 shrink-0 font-semibold">{i + 1}층</span>
                  <label className="flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap text-[13px] text-ink2">높이<input aria-label={`${i + 1}층 높이`} inputMode="decimal" className="field num min-w-0 text-ink" value={t.height} onChange={(e) => (upTier(i, { height: e.target.value }), setError(''))} /></label>
                  <label className="flex items-center gap-2 whitespace-nowrap text-[13px] text-ink2">칸<select aria-label={`${i + 1}층 칸 수`} className="field num w-16! text-ink" value={t.cells} onChange={(e) => upTier(i, { cells: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</select></label>
                  <span className="flex"><IconButton label="위로" icon={ChevronUp} disabled={i === 0} onClick={() => move(i, -1)} /><IconButton label="아래로" icon={ChevronDown} disabled={i === tiers.length - 1} onClick={() => move(i, 1)} /><IconButton label={`${i + 1}층 지우기`} icon={X} disabled={tiers.length === 1} onClick={() => setTiers((l) => l.filter((_, k) => k !== i))} /></span>
                </li>
              ))}
            </ul>
            {lost > 0 && <p className="mt-2 text-[14px] font-semibold text-amber">지운 층에 있던 피규어 {lost}개는 미배치로 돌아갑니다</p>}
          </div>
        </div>
        <div className="flex items-start justify-center rounded-ctl bg-sunk p-6">
          {preview ? <div className="w-full" style={{ maxWidth: `min(100%, ${(520 * preview.width) / preview.tiers.reduce((n, t) => n + t.height + 2, 6)}px)` }}><CabinetView cabinet={preview} figures={new Map(figures.map((f) => [f.id, f]))} /></div> : <p className="py-16 text-ink2">크기를 넣으면 미리 보여 줍니다</p>}
        </div>
      </div>
    </Modal>
  );
}
