import type { Metadata } from 'next';
import { SceneList } from '@/components/scan/SceneList';
export const metadata: Metadata = { title: '사진 스캔' };
export default function Page() {
  return <SceneList />;
}
