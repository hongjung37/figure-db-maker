import type { Metadata } from 'next';
import { PlannerPage } from '@/components/planner/PlannerPage';
export const metadata: Metadata = { title: '배치' };
export default async function Page({ searchParams }: { searchParams: Promise<{ cabinet?: string; figure?: string }> }) {
  const p = await searchParams;
  return <PlannerPage initialCabinet={p.cabinet} initialFigure={p.figure} />;
}
