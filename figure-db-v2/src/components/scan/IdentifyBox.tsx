'use client';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Link2, ScanEye } from 'lucide-react';
import { api, errorText } from '@/client/api';
import { useSettings } from '@/client/data';
import { CATEGORY_LABEL, displayName, type Box, type FigureView } from '@/lib/domain';
import { compareFigures } from '@/lib/duplicates';
import type { IdentifyHit } from '@/providers/types';
import { Button } from '../ui';

export type PhotoHit = Omit<IdentifyHit, 'thumbnail'> & { photo: string | null };

/** 이 박스를 잘라 외부에 보내 제품을 찾는다. 데이터 > 연동에서 켰을 때만 보인다. */
export function IdentifyBox({ box, figures, onFlush, onLink, onPick }: { box: Box; figures: FigureView[]; onFlush: () => Promise<void>; onLink: (figureId: string) => void; onPick: (h: PhotoHit) => void }) {
  const { identify } = useSettings();
  const { data, error, isFetching, refetch } = useQuery({
    // 요금이 들 수 있어 눌렀을 때만 부르고, 한 번 받은 결과는 박스를 옮기거나 키우기 전까지 다시 쓴다
    queryKey: ['identify', identify, box.id, box.x, box.y, box.w, box.h],
    queryFn: async () => {
      await onFlush();
      return api<{ provider: string; hits: PhotoHit[] }>(`/api/boxes/${box.id}/identify`, { method: 'POST' });
    },
    enabled: false,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  if (!identify) return null;
  return (
    <section aria-label="사진으로 제품 찾기" className="mb-4">
      <Button className="w-full" icon={ScanEye} disabled={isFetching} onClick={() => void refetch()}>{isFetching ? '찾는 중' : data ? '다시 찾기' : '사진으로 제품 찾기'}</Button>
      <p role="status" className="mt-1.5 text-[13px] text-ink2">{isFetching ? '30초쯤 걸릴 수 있습니다' : error ? <span className="font-semibold text-red">{errorText(error)}</span> : data && !data.hits.length ? '찾은 제품이 없습니다. 아래에서 직접 골라 주세요.' : '누르면 이 박스만 잘라 외부로 보냅니다.'}</p>
      {!isFetching && !!data?.hits.length && (
        <ul className="mt-2 divide-y divide-line border-y border-line">
          {data.hits.map((h, i) => {
            const mine = figures.find((f) => f.status !== 'sold' && compareFigures({ ...h, id: '', manufacturer: '', status: 'owned' }, f));
            return (
              <li key={i} className="flex gap-3 py-2.5">
                {h.photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={h.photo} alt="" className="h-16 w-12 shrink-0 rounded-[3px] bg-sunk object-contain" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[14.5px] font-semibold leading-tight">{h.name}</p>
                  <p className="truncate text-[12.5px] text-ink2">{[h.character, h.series, h.subtype || CATEGORY_LABEL[h.category]].filter(Boolean).join(', ')}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {mine && <Button size="sm" icon={Link2} onClick={() => onLink(mine.id)}>{displayName(mine)}에 연결</Button>}
                    <Button size="sm" variant={mine ? 'ghost' : 'line'} onClick={() => onPick(h)}>이 정보로 등록</Button>
                    {h.refUrl && <a href={h.refUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[12.5px] text-ink2 underline underline-offset-4 hover:text-ink"><ExternalLink size={12} aria-hidden />{h.site || '상품 페이지'}</a>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
