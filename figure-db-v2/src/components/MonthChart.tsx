'use client';
import { Bar, BarChart, CartesianGrid, Rectangle, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { figureImage, won, wonShort, type FigureView } from '@/lib/domain';
import type { MonthCell } from '@/lib/stats';

type TickProps = { x?: number | string; y?: number | string; payload?: { value: string } };
type ShapeProps = { x?: number; y?: number; width?: number; height?: number; payload?: MonthCell };

/** 막대 아래, 그 달에 발매된 피규어를 함께 세워 돈과 물건을 같은 축에서 읽게 한다 */
export default function MonthChart({ cells, now, selected, onSelect, figures }: { cells: MonthCell[]; now: string; selected: string; onSelect: (ym: string) => void; figures: Map<string, FigureView> }) {
  const Tick = ({ x = 0, y = 0, payload }: TickProps) => {
    const c = cells.find((v) => v.ym === payload?.value);
    if (!c) return null;
    const m = Number(c.ym.slice(5));
    const on = c.ym === selected;
    const rel = c.releases.slice(0, c.releases.length > 2 ? 1 : 2);
    return (
      <g transform={`translate(${x},${y})`} onClick={() => onSelect(c.ym)} style={{ cursor: 'pointer' }}>
        <rect x={-21} y={0} width={42} height={92} rx={4} fill={on ? 'var(--glass-soft)' : 'transparent'} />
        <text y={18} textAnchor="middle" fontSize={13} fontWeight={on || c.ym === now ? 700 : 500} fill={on ? 'var(--ink)' : 'var(--ink2)'}>{c.ym === now ? '이번 달' : `${m}월`}</text>
        {(m === 1 || c === cells[0]) && <text y={33} textAnchor="middle" fontSize={11.5} fill="var(--ink3)">{c.ym.slice(0, 4)}</text>}
        {rel.map((r, i) => <image key={r.figureId} href={figureImage(figures.get(r.figureId)!)} x={c.releases.length > 1 ? -20 + i * 19 : -13} y={40} width={c.releases.length > 1 ? 21 : 26} height={46} preserveAspectRatio="xMidYMax meet" />)}
        {c.releases.length > 2 && <text x={19} y={60} textAnchor="end" fontSize={11.5} fontWeight={700} fill="var(--ink2)">+{c.releases.length - 1}</text>}
      </g>
    );
  };
  const shape = (color: string, top: boolean) =>
    function BarShape({ x = 0, y = 0, width = 0, height = 0, payload }: ShapeProps) {
      if (!height) return null;
      // 두 색이 맞닿는 자리는 2px 띄우고, 맨 위 조각만 둥글린다
      const crown = top || !payload?.due;
      const gap = top && payload?.paid ? 2 : 0;
      return <Rectangle x={x} y={y} width={width} height={Math.max(1, height - gap)} radius={crown ? [3, 3, 0, 0] : 0} fill={color} opacity={payload?.ym === selected ? 1 : 0.82} />;
    };
  // 눈금은 5만·10만처럼 읽기 쉬운 단위로 끊는다
  const max = Math.max(...cells.map((c) => c.paid + c.due), 10000);
  const unit = [1, 2, 5].flatMap((k) => [3, 4, 5, 6, 7, 8].map((e) => k * 10 ** e)).sort((a, b) => a - b).find((u) => max / u <= 5) ?? max;
  const ticks = Array.from({ length: Math.ceil(max / unit) + 1 }, (_, i) => i * unit);
  return (
    <ResponsiveContainer width="100%" height={330}>
      <BarChart data={cells} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="34%" onClick={(s) => s?.activeLabel && onSelect(String(s.activeLabel))} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <YAxis width={46} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: 'var(--ink3)' }} tickFormatter={(v: number) => (v ? wonShort(v) : '0')} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} />
        <XAxis dataKey="ym" interval={0} height={96} tickLine={false} axisLine={{ stroke: 'var(--line2)' }} tick={<Tick />} />
        <ReferenceLine x={now} stroke="none" />
        <Tooltip
          cursor={{ fill: 'var(--sunk)', opacity: 0.7 }}
          isAnimationActive={false}
          content={({ active, payload }) => {
            const c = payload?.[0]?.payload as MonthCell | undefined;
            if (!active || !c) return null;
            return (
              <div className="num rounded-ctl border border-line2 bg-panel px-3 py-2 text-[13px] shadow-lg">
                <b>{c.ym.replace('-', '년 ').replace(' 0', ' ')}월</b>
                {c.paid > 0 && <div>낸 돈 {won(c.paid)}</div>}
                {c.due > 0 && <div>낼 돈 {won(c.due)}</div>}
                {!c.paid && !c.due && <div className="text-ink2">지출 없음</div>}
                {c.releases.length > 0 && <div className="text-ink2">발매 {c.releases.length}개</div>}
              </div>
            );
          }}
        />
        <Bar dataKey="paid" stackId="a" isAnimationActive={false} shape={shape('var(--glass-mark)', false)} />
        <Bar dataKey="due" stackId="a" isAnimationActive={false} shape={shape('var(--amber-mark)', true)} />
      </BarChart>
    </ResponsiveContainer>
  );
}
