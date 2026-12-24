import type { Metadata } from 'next';
import { SceneEditor } from '@/components/scan/SceneEditor';
export const metadata: Metadata = { title: '진열장 사진' };
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ box?: string }> }) {
  const { id } = await params;
  return <SceneEditor key={id} id={id} initialBox={(await searchParams).box} />;
}
