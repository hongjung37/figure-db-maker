'use client';
import { clsx } from 'clsx';
import { ImageUp } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, errorText } from '@/client/api';
import { useRefresh, useScenes } from '@/client/data';
import { toast } from '@/client/toast';
import type { Scene } from '@/lib/domain';

export function SceneList() {
  const scenes = useScenes();
  const refresh = useRefresh();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState('');
  async function upload(files: FileList | null) {
    const list = [...(files ?? [])];
    if (!list.length || busy) return;
    let last: Scene | null = null;
    for (const [i, file] of list.entries()) {
      setBusy(list.length > 1 ? `${i + 1}/${list.length} 올리는 중` : '올리는 중');
      const body = new FormData();
      body.append('file', file);
      try {
        last = await api<Scene>('/api/scenes', { method: 'POST', body });
      } catch (e) {
        toast(`${file.name}: ${errorText(e)}`, { tone: 'error' });
      }
    }
    setBusy('');
    await refresh();
    if (last && list.length === 1) router.push(`/scan/${last.id}`);
  }
  return (
    <div>
      <h1 className="text-[30px]">사진 스캔</h1>
      <p className="mt-1 max-w-[62ch] text-ink2">진열장 사진에서 피규어마다 박스를 그려 컬렉션과 연결합니다. 연결해 두면 사진이 눌러 볼 수 있는 지도가 됩니다.</p>
      <div className="mt-7 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 wide:grid-cols-4">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => input.current?.click()}
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => (e.preventDefault(), setOver(false), void upload(e.dataTransfer.files))}
          className={clsx('flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-ctl border-2 border-dashed px-6 text-center transition-colors', over ? 'border-glassmark bg-glasssoft' : 'border-line2 hover:border-ink3 hover:bg-panel')}
        >
          <ImageUp size={30} strokeWidth={1.6} className="text-ink3" aria-hidden />
          <span className="text-[17px] font-semibold">{busy || '진열장 사진 올리기'}</span>
          <span className="text-[14px] text-ink2">여기로 끌어다 놓아도 됩니다. JPG, PNG, WebP</span>
          <span className="text-[13px] text-ink3">사진은 이 컴퓨터의 data 폴더에만 저장됩니다</span>
        </button>
        <input ref={input} hidden multiple type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
        {scenes.map((s) => (
          <Link key={s.id} href={`/scan/${s.id}`} className="group block">
            <span className="block aspect-[4/3] overflow-hidden rounded-ctl bg-sunk">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${s.image}`} alt="" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
            </span>
            <span className="mt-2.5 block font-display text-[18px] font-semibold">{s.title}</span>
            <span className="num text-[14px] text-ink2">{s.boxCount ? `박스 ${s.boxCount}개 중 ${s.linkedCount}개 연결됨` : '아직 박스가 없습니다. 자동 탐지를 실행해 보세요'}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
