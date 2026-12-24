import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ShareView } from '@/components/share/ShareView';
import { getDb } from '@/server/db';
import { sharePayload } from '@/server/shares';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await sharePayload(await getDb(), (await params).id);
  return { title: p?.config.title ?? '없는 페이지', description: p?.config.message, robots: { index: false } };
}
export default async function Page({ params }: P) {
  const p = await sharePayload(await getDb(), (await params).id);
  if (!p) notFound();
  return <ShareView data={p} />;
}
