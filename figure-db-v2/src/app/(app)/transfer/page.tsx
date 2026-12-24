import type { Metadata } from 'next';
import { DataPage, type DataTab } from '@/components/transfer/DataPage';
export const metadata: Metadata = { title: '데이터' };
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const t = (['export', 'import', 'backup', 'connect', 'sample'] as const).find((x) => x === tab) ?? 'export';
  return <DataPage key={t} initial={t as DataTab} />;
}
