import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StatsPage } from '@/components/stats/StatsPage';
export const metadata: Metadata = { title: '통계' };
export default function Page() {
  return <Suspense><StatsPage /></Suspense>;
}
