import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Collection } from '@/components/collection/Collection';
export const metadata: Metadata = { title: '컬렉션' };
export default function Page() {
  return <Suspense><Collection /></Suspense>;
}
