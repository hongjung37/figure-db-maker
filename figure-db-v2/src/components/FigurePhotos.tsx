'use client';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, ExternalLink, ImageUp } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { api, errorText } from '@/client/api';
import { useFigurePhotos, useRefresh } from '@/client/data';
import { toast } from '@/client/toast';
import { dateLabel, displayName, isGoods, type FigureView } from '@/lib/domain';
import { SHOWN, type Shot } from '@/lib/photos';
import { Button, IconButton, Modal } from './ui';

const TITLE = '내가 찍은 사진';
const src = (s: Shot, size: 'thumb' | 'view') => `/api/photos/${size}/${s.id}`;
const when = (at: string | null) => (at ? dateLabel(at.slice(0, 10)) : '날짜 모름');
const link = 'inline-flex items-center gap-1 text-[13px] font-semibold underline decoration-line2 underline-offset-4 hover:decoration-ink';

/** 옆 패널의 사진 칸. 사진 앱을 연결했을 때만 나오고, 앱이 꺼져 있으면 한 줄로 접힌다 */
export function FigurePhotos({ figure: f }: { figure: FigureView }) {
  const { on, data, failed } = useFigurePhotos(f);
  const [order, setOrder] = useState<'recent' | 'best'>('recent');
  const [at, setAt] = useState<number | null>(null);
  if (!on || data?.state === 'off') return null;
  const line = (text: string) => <p className="flex min-h-6 items-baseline justify-between gap-3 text-[13px] text-ink3"><span className="shrink-0">{TITLE}</span><span className="text-right">{text}</span></p>;
  if (!data) return line(failed ? '불러오지 못했습니다' : '');
  if (data.state === 'down') return line('사진장이 꺼져 있습니다');
  // 아직 내 손에 없는 것과 굿즈는 안 찍은 것이 당연하다
  const expected = f.status !== 'wish' && f.status !== 'preorder' && !isGoods(f);
  if (data.state === 'unknown') return expected ? line('사진장에서 동기화하면 나옵니다') : null;
  const all = <a href={data.url} target="_blank" rel="noreferrer noopener" className={link}>사진장에서 모두 보기<ExternalLink size={13} aria-hidden /></a>;
  if (!data.count) {
    if (data.groupCount || data.characterCount)
      return (
        <section>
          <h3 className="text-[14px]">{TITLE}</h3>
          <p className="num mb-1.5 mt-1 text-[14px] leading-relaxed text-ink2">{[
            data.groupCount ? `따로 찍은 컷은 없고, 진열장 전체를 찍은 컷 ${data.groupCount}개에 함께 나옵니다.` : '이 제품으로 이어진 컷은 없습니다.',
            data.characterCount > 0 && `같은 캐릭터를 찍은 컷이 ${data.characterCount.toLocaleString('ko-KR')}개 있지만 다른 제품일 수 있습니다.`,
          ].filter(Boolean).join(' ')}</p>
          {all}
        </section>
      );
    return expected ? line('아직 찍지 않았습니다') : null;
  }
  const picks = order === 'best' && data.best.length ? data.best : data.recent;
  return (
    <section>
      <h3 className="flex items-baseline justify-between text-[14px]">{TITLE}<span className="num text-[12.5px] font-normal text-ink3">{data.count.toLocaleString('ko-KR')}컷{data.lastAt && `, 마지막 ${when(data.lastAt)}`}</span></h3>
      {picks.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-1.5">
          {picks.slice(0, SHOWN).map((s, i) => (
            <li key={s.id}>
              <button type="button" aria-label={`${when(s.at)} 사진 크게 보기`} onClick={() => setAt(i)} className="block aspect-square w-full overflow-hidden bg-sunk transition-opacity hover:opacity-85">
                <Photo key={s.id} shot={s} size="thumb" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex min-h-8 flex-wrap items-center justify-between gap-x-3">
        {all}
        {data.count > SHOWN && data.best.length > 0 && (
          <span role="group" aria-label="사진 고르는 기준" className="-mr-2 flex">
            {([['recent', '최근'], ['best', '베스트']] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={order === v} onClick={() => setOrder(v)} className={clsx('min-h-8 rounded-ctl px-2.5 text-[13px] font-semibold', order === v ? 'bg-marksoft text-accent' : 'text-ink2 hover:bg-sunk')}>{label}</button>)}
          </span>
        )}
      </div>
      {!f.image && picks.length > 0 && <p className="text-[13px] text-ink3">사진을 눌러 대표 사진으로 쓸 수 있습니다.</p>}
      {at !== null && picks[at] && <Viewer figure={f} shots={picks} at={at} onMove={setAt} onClose={() => setAt(null)} />}
    </section>
  );
}

/** 못 받은 사진은 깨진 그림 대신 빈 칸으로 둔다 */
function Photo({ shot, size, className }: { shot: Shot; size: 'thumb' | 'view'; className: string }) {
  const [bad, setBad] = useState(false);
  if (bad) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src(shot, size)} alt={`${when(shot.at)}에 찍은 사진`} loading={size === 'thumb' ? 'lazy' : undefined} decoding="async" draggable={false} onError={() => setBad(true)} className={className} />;
}

function Viewer({ figure: f, shots, at, onMove, onClose }: { figure: FigureView; shots: Shot[]; at: number; onMove: (i: number) => void; onClose: () => void }) {
  const refresh = useRefresh();
  const [busy, setBusy] = useState(false);
  const shot = shots[at];
  const step = (d: 1 | -1) => onMove((at + d + shots.length) % shots.length);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation(); // 뒤에 있는 패널이 다음 피규어로 넘어가지 않게 한다
    if (shots.length > 1) step(e.key === 'ArrowRight' ? 1 : -1);
  };
  const asCover = async () => {
    setBusy(true);
    try {
      await api(`/api/figures/${f.id}/image`, { method: 'POST', json: { photo: shot.id } });
      await refresh();
      toast('대표 사진으로 저장했습니다', {
        action: {
          label: '되돌리기',
          run: async () => {
            try {
              await api(`/api/figures/${f.id}/image`, { method: 'DELETE' });
              await refresh();
            } catch (e) {
              toast(errorText(e), { tone: 'error' });
            }
          },
        },
      });
      onClose();
    } catch (e) {
      toast(errorText(e), { tone: 'error' });
      setBusy(false);
    }
  };
  return (
    <div onKeyDown={onKey}>
      <Modal
        open
        onClose={onClose}
        title={`${displayName(f)}, ${when(shot.at)}`}
        width={1200}
        footer={
          <>
            {!f.image && (
              <span className="mr-auto flex flex-wrap items-center gap-x-3 gap-y-1">
                <Button icon={ImageUp} disabled={busy} onClick={() => void asCover()}>{busy ? '저장 중' : '대표 사진으로 쓰기'}</Button>
                <span className="text-[13px] text-ink3">대표 사진은 공유 페이지와 백업에도 나갑니다</span>
              </span>
            )}
            {shots.length > 1 && (
              <span className="flex items-center">
                <span className="num mr-2 text-[13px] text-ink2"><b className="text-ink">{at + 1}</b> / {shots.length}</span>
                <IconButton label="이전 사진 (←)" icon={ChevronLeft} onClick={() => step(-1)} />
                <IconButton label="다음 사진 (→)" icon={ChevronRight} onClick={() => step(1)} />
              </span>
            )}
          </>
        }
      >
        {/* 큰 사진이 오기 전에는 작은 사진을 깔아 둔다 */}
        <div className="h-[calc(min(86dvh,860px)-150px)] bg-sunk bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${src(shot, 'thumb')}")` }}>
          <Photo key={shot.id} shot={shot} size="view" className="size-full object-contain" />
        </div>
      </Modal>
    </div>
  );
}
