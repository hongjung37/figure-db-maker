'use client';
import { clsx } from 'clsx';
import { useRef, useState } from 'react';
import { displayName, type Cabinet, type FigureView, type Placement } from '@/lib/domain';
import { snap, type Dims, type Issue } from '@/lib/planner';

/** 한 층의 바닥. 앞뒤로 겹쳐 놓을 때 정면에서는 안 보이는 깊이를 여기서 맞춘다. */
export function TopView({ cabinet, tierId, label, placements, dims, figures, issues, selected, onSelect, onMove }: { cabinet: Cabinet; tierId: string; label: string; placements: Placement[]; dims: Map<string, Dims>; figures: Map<string, FigureView>; issues: Map<string, Issue[]>; selected: string | null; onSelect: (id: string) => void; onMove: (p: Placement) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<Placement | null>(null);
  const start = useRef<{ p: Placement; x: number; y: number } | null>(null);
  const tier = cabinet.tiers.find((t) => t.id === tierId);
  if (!tier) return null;
  const moved = (e: React.PointerEvent): Placement | null => {
    const st = start.current;
    const r = ref.current?.getBoundingClientRect();
    if (!st || !r) return null;
    const dx = ((e.clientX - st.x) / r.width) * cabinet.width;
    const dz = -((e.clientY - st.y) / r.height) * cabinet.depth;
    return live || Math.hypot(dx, dz) > 0.6 ? snap(cabinet, tier, placements, dims, { ...st.p, x: st.p.x + dx, z: st.p.z + dz }, 1.2) : null;
  };
  const here = placements.filter((p) => p.tierId === tierId && dims.has(p.figureId) && figures.has(p.figureId));
  return (
    <div className="mx-auto max-w-[680px] lg:mt-3 wide:mt-1 wide:max-w-none">
      <div className="mb-1.5 flex justify-between text-[13.5px]"><h3 className="font-sans! text-[13.5px] font-semibold! tracking-normal!">{label}</h3><span className="text-ink2">끌어서 앞뒤 위치를 맞춥니다</span></div>
      <div ref={ref} className="relative w-full overflow-hidden border border-line2 bg-panel" style={{ aspectRatio: `${cabinet.width} / ${cabinet.depth}`, backgroundImage: 'linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)', backgroundSize: `${(500 / cabinet.width).toFixed(3)}% ${(500 / cabinet.depth).toFixed(3)}%` }}>
        {Array.from({ length: tier.cells - 1 }, (_, i) => <i key={i} className="absolute inset-y-0 w-1 -translate-x-1/2 bg-[var(--edge)]" style={{ left: `${((i + 1) / tier.cells) * 100}%` }} />)}
        {here.map((o) => {
          const p = live?.figureId === o.figureId ? live : o;
          const s = dims.get(o.figureId)!;
          const f = figures.get(o.figureId)!;
          const bad = issues.get(o.figureId)?.some((i) => i.kind === 'overlap' || i.kind === 'wide' || i.kind === 'deep' || i.kind === 'divider');
          return (
            <button
              key={o.figureId}
              type="button"
              aria-label={`${displayName(f)}, 앞에서 ${p.z}cm`}
              onClick={() => onSelect(o.figureId)}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                start.current = { p: o, x: e.clientX, y: e.clientY };
                onSelect(o.figureId);
              }}
              onPointerMove={(e) => {
                const p = moved(e);
                if (p) setLive(p);
              }}
              onPointerUp={(e) => {
                const p = moved(e);
                if (p) onMove(p);
                start.current = null;
                setLive(null);
              }}
              onPointerCancel={() => {
                start.current = null;
                setLive(null);
              }}
              className={clsx('absolute flex cursor-move touch-none items-center justify-center overflow-hidden rounded-[45%] border-2 text-[12.5px] font-semibold', bad ? 'border-red bg-redsoft text-red' : selected === o.figureId ? 'border-glassmark bg-glasssoft' : 'border-line2 bg-wall')}
              style={{ left: `${(p.x / cabinet.width) * 100}%`, bottom: `${(p.z / cabinet.depth) * 100}%`, width: `${(s.w / cabinet.width) * 100}%`, height: `${(s.d / cabinet.depth) * 100}%`, zIndex: selected === o.figureId ? 2 : 1 }}
            >
              <span className="truncate px-1">{displayName(f)}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-center text-[12.5px] text-ink3">앞 유리 쪽</p>
    </div>
  );
}
