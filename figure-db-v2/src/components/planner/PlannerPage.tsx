'use client';
import { clsx } from 'clsx';
import { Plus, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useFreshCabinets } from '@/client/data';
import { Button, Empty } from '../ui';
import { CabinetDialog } from './CabinetDialog';
import { Planner } from './Planner';

export function PlannerPage({ initialCabinet, initialFigure }: { initialCabinet?: string; initialFigure?: string }) {
  const { cabinets, ready } = useFreshCabinets();
  const [id, setId] = useState(initialCabinet);
  const [dialog, setDialog] = useState<'new' | 'edit' | null>(null);
  const cab = cabinets.find((c) => c.id === id) ?? cabinets[0];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <h1 className="text-[28px] font-extrabold">배치</h1>
        <div role="tablist" aria-label="진열장" className="flex min-w-0 flex-wrap gap-1">
          {cabinets.map((c) => (
            <button key={c.id} role="tab" aria-selected={c === cab} type="button" onClick={() => { setId(c.id); window.history.replaceState(null, '', `/planner?cabinet=${c.id}`); }} className={clsx('min-h-9 max-w-[220px] truncate rounded-ctl px-3 text-[14.5px] font-semibold', c === cab ? 'bg-marksoft text-accent' : 'text-ink2 hover:bg-sunk')}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          {cab && <Button icon={Settings2} onClick={() => setDialog('edit')}>크기와 층</Button>}
          <Button icon={Plus} onClick={() => setDialog('new')}>새 진열장</Button>
        </div>
      </div>
      {!ready ? <div className="h-[70vh]" /> : cab ? (
        <Planner key={`${cab.id}:${cab.width}x${cab.depth}:${cab.tiers.map((t) => `${t.id}${t.height}${t.cells}`).join()}`} cabinet={cab} initialFigure={initialFigure} />
      ) : (
        <Empty title="진열장을 하나 만들어 보세요" action={<Button variant="solid" icon={Plus} onClick={() => setDialog('new')}>새 진열장</Button>}>가로, 깊이, 층 높이를 넣으면 피규어를 실제 비율로 놓아 보고 들어가는지 바로 확인할 수 있습니다.</Empty>
      )}
      {dialog && <CabinetDialog cabinet={dialog === 'edit' ? cab : undefined} onClose={() => setDialog(null)} onSaved={(c) => c && setId(c.id)} />}
    </div>
  );
}
