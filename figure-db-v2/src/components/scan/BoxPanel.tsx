'use client';
import { clsx } from 'clsx';
import { Eraser, ImageDown, Link2, Link2Off, Maximize2, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorText } from '@/client/api';
import { useSettings } from '@/client/data';
import { toast } from '@/client/toast';
import { useUi } from '@/client/ui-state';
import { displayName, isGoods, type Box, type FigureView } from '@/lib/domain';
import { searchScore } from '@/lib/text';
import { FigureArt } from '../FigureArt';
import { Button, StatusBadge } from '../ui';
import { drawCrop } from './crop';
import { IdentifyBox, type PhotoHit } from './IdentifyBox';

interface Props {
  box: Box | null;
  boxes: Box[];
  img: HTMLImageElement | null;
  figures: FigureView[];
  sceneId: string;
  hover: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  onPatch: (id: string, p: Partial<Box>) => void;
  onRemove: (id: string) => void;
  onLink: (id: string, figureId: string | null) => void;
  onFlush: () => Promise<void>;
  /** 대표 사진이 바뀐 피규어의 id를 돌려준다 */
  onCrop: (id: string, cutout: boolean) => Promise<string | null>;
  onCropAll: () => Promise<void>;
  bulk: string;
}

function CropCanvas({ img, box, side, className }: { img: HTMLImageElement | null; box: Box; side: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { x, y, w, h } = box;
  useEffect(() => {
    if (!img || !ref.current) return;
    const c = ref.current;
    const paint = () => drawCrop(c, img, { x, y, w, h }, side);
    if (img.complete && img.naturalWidth) paint();
    else {
      img.addEventListener('load', paint, { once: true });
      return () => img.removeEventListener('load', paint);
    }
  }, [img, x, y, w, h, side]);
  return <canvas ref={ref} className={className} aria-hidden />;
}

export function BoxPanel(p: Props) {
  return <aside aria-label="박스 정보">{p.box ? <One {...p} box={p.box} /> : <List {...p} />}</aside>;
}

function List({ boxes, img, figures, hover, onHover, onSelect, onCropAll, bulk }: Props) {
  const { vision } = useSettings();
  // 기본값은 빈 문자열이고, 로컬을 다시 고르면 local-로 시작하는 id가 들어온다
  const ai = !!vision && !vision.startsWith('local-');
  const byId = new Map(figures.map((f) => [f.id, f]));
  const loose = boxes.filter((b) => !b.figureId).length;
  if (!boxes.length)
    return (
      <div className="text-ink2">
        <h2 className="text-[19px] text-ink">박스가 없습니다</h2>
        {ai ? (
          <p className="mt-2">AI 탐지기는 겹쳐 선 피규어도 찾습니다. 포스터나 책 표지는 대부분 걸러 내지만, 남은 그림에 생긴 박스는 지워 주세요. 탐지기는 <Link href="/transfer?tab=connect" className="font-semibold text-accent underline underline-offset-4">데이터 &gt; 연동</Link>에서 바꿉니다.</p>
        ) : (
          <p className="mt-2">자동 탐지는 배경이 단순한 사진에서 잘 듣습니다. 포스터나 책 앞에 여럿이 겹쳐 있으면 놓치기 쉬우니 직접 그리는 편이 빠릅니다. AI 탐지기는 <Link href="/transfer?tab=connect" className="font-semibold text-accent underline underline-offset-4">데이터 &gt; 연동</Link>에서 고릅니다.</p>
        )}
      </div>
    );
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[19px]">박스 {boxes.length}개</h2>
        {loose > 0 && <span className="text-[14px] font-semibold text-amber">{loose}개 연결 안 됨</span>}
      </div>
      <ul className="mt-2 max-h-[min(56dvh,600px)] overflow-y-auto border-t border-line">
        {[...boxes].sort((a, b) => Number(!!a.figureId) - Number(!!b.figureId) || a.y - b.y || a.x - b.x).map((b) => {
          const f = b.figureId ? byId.get(b.figureId) : null;
          return (
            <li key={b.id} className="border-b border-line">
              <button type="button" onClick={() => onSelect(b.id)} onPointerEnter={() => onHover(b.id)} onPointerLeave={() => onHover(null)} className={clsx('flex min-h-14 w-full items-center gap-3 px-1.5 py-1 text-left', hover === b.id ? 'bg-marksoft' : 'hover:bg-sunk')}>
                <CropCanvas img={img} box={b} side={96} className="h-12 w-12 rounded-[3px] object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{f ? displayName(f) : b.label || '이름 없는 박스'}</span>
                  <span className={clsx('block truncate text-[13px]', f ? 'text-ink2' : 'text-amber')}>{f ? f.name : '피규어와 연결해 주세요'}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button className="mt-4 w-full" icon={ImageDown} disabled={!!bulk} onClick={() => void onCropAll()}>{bulk ? `저장 중 ${bulk}` : '모든 박스를 썸네일로 저장'}</Button>
      <p className="mt-1.5 text-[13px] text-ink2">연결된 피규어의 대표 사진이 이 사진에서 잘라 낸 것으로 바뀝니다.</p>
    </div>
  );
}

function One({ box, img, figures, sceneId, onSelect, onPatch, onRemove, onLink, onFlush, onCrop }: Props & { box: Box }) {
  const { openFigure, openNew } = useUi();
  const [busy, setBusy] = useState<'' | 'crop' | 'cut'>('');
  const [q, setQ] = useState('');
  const [label, setLabel] = useState(box.label);
  useEffect(() => {
    setLabel(box.label);
    setQ('');
  }, [box.id, box.label]);
  const f = box.figureId ? figures.find((x) => x.id === box.figureId) : null;
  const hits = useMemo(() => {
    const pool = figures.filter((x) => !isGoods(x) && (x.status === 'owned' || x.status === 'preorder'));
    const list = q.trim() ? figures.map((x) => ({ x, s: searchScore(q, [x.character, x.name, x.series, x.manufacturer]) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).map((r) => r.x) : [...pool].sort((a, b) => Number(!!a.box) - Number(!!b.box));
    return list.slice(0, 7);
  }, [figures, q]);
  const crop = async (cut: boolean) => {
    setBusy(cut ? 'cut' : 'crop');
    try {
      const owner = await onCrop(box.id, cut);
      const who = owner && figures.find((x) => x.id === owner);
      toast(who ? `${displayName(who)}의 대표 사진으로 저장했습니다` : '썸네일을 저장했습니다. 사진이 없는 피규어와 연결하면 대표 사진이 됩니다');
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
    } finally {
      setBusy('');
    }
  };
  const create = async (hit?: PhotoHit) => {
    try {
      await onFlush();
    } catch (e) {
      return toast(errorText(e), { tone: 'error' });
    }
    openNew({
      values: hit ? { name: hit.name, character: hit.character || box.label, series: hit.series, category: hit.category, subtype: hit.subtype, scale: hit.scale, refUrl: hit.refUrl } : { character: box.label },
      boxId: box.id,
      photo: hit?.photo,
      onCreated: async (nf) => {
        onLink(box.id, nf.id);
        // 직접 고른 사진이 없으면 이 박스를 잘라 대표 사진으로 쓴다
        if (!nf.image && !nf.art) await onCrop(box.id, false).catch((e) => toast(errorText(e), { tone: 'error' }));
      },
    });
  };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="truncate text-[19px]">{f ? displayName(f) : box.label || '새 박스'}</h2>
        <Button size="sm" variant="ghost" onClick={() => onSelect(null)}>목록 보기</Button>
      </div>
      <div className="flex gap-4">
        <div className="flex h-[170px] w-[136px] shrink-0 items-center justify-center rounded-ctl bg-sunk p-2"><CropCanvas img={img} box={box} side={400} className="max-h-full max-w-full" /></div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Button size="sm" icon={ImageDown} disabled={!!busy} onClick={() => void crop(false)} className="w-full">{busy === 'crop' ? '저장 중' : '썸네일로 저장'}</Button>
          <Button size="sm" icon={Eraser} disabled={!!busy} onClick={() => void crop(true)} className="w-full">{busy === 'cut' ? '지우는 중' : '배경 지우고 저장'}</Button>
          <p className="num text-[12.5px] leading-snug text-ink2">{Math.round(box.w)}×{Math.round(box.h)}px{box.source === 'auto' && box.confidence != null && <><br />자동 탐지, 확신 {Math.round(box.confidence * 100)}%</>}</p>
          {box.crop && <p className="text-[12.5px] font-semibold text-accent">썸네일 저장됨</p>}
        </div>
      </div>
      {f ? (
        <div className="flex items-center gap-3 border-y border-line py-3">
          <FigureArt figure={f} className="h-16 w-12" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{f.name}</p>
            <StatusBadge status={f.status} />
          </div>
          <div className="flex flex-col gap-1">
            <Button size="sm" icon={Maximize2} onClick={() => openFigure(f.id)}>열기</Button>
            <Button size="sm" variant="ghost" icon={Link2Off} onClick={() => onLink(box.id, null)}>연결 끊기</Button>
          </div>
        </div>
      ) : (
        <div>
          <IdentifyBox box={box} figures={figures} onFlush={onFlush} onLink={(fid) => onLink(box.id, fid)} onPick={(h) => void create(h)} />
          <p className="mb-1.5 text-[13px] font-semibold text-ink2">어떤 피규어인가요</p>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink3" aria-hidden />
            <input aria-label="연결할 피규어 찾기" className="field pl-9!" placeholder="내 컬렉션에서 찾기" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0] && onLink(box.id, hits[0].id)} />
          </div>
          <ul className="mt-1.5 max-h-[270px] overflow-y-auto">
            {hits.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => onLink(box.id, x.id)} className="flex min-h-11 w-full items-center gap-2.5 rounded-ctl px-1.5 text-left hover:bg-sunk">
                  <FigureArt figure={x} shadow={false} className="h-9 w-8" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold leading-tight">{displayName(x)}</span><span className="block truncate text-[12.5px] leading-tight text-ink2">{x.name}</span></span>
                  {x.box && <span className="flex shrink-0 items-center gap-1 text-[12px] text-ink3"><Link2 size={12} aria-hidden />{x.box.sceneId === sceneId ? '이 사진' : '다른 사진'}</span>}
                </button>
              </li>
            ))}
            {!hits.length && <li className="py-2 text-[14px] text-ink2">찾은 피규어가 없습니다</li>}
          </ul>
          <Button className="mt-2 w-full" icon={Plus} onClick={() => void create()}>새 피규어로 등록</Button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <label className="min-w-0 flex-1 text-[13px] font-semibold text-ink2">
          박스 이름
          <input className="field mt-1 font-normal text-ink" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label.trim() !== box.label && onPatch(box.id, { label: label.trim() })} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()} />
        </label>
        <Button variant="danger" icon={Trash2} onClick={() => onRemove(box.id)}>박스 삭제</Button>
      </div>
    </div>
  );
}
