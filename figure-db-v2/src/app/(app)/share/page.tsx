import type { Metadata } from 'next';
import { SharePage } from '@/components/share/SharePage';
export const metadata: Metadata = { title: '공유' };
export default function Page() {
  return <SharePage />;
}
