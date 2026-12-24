import { AppShell } from '@/components/AppShell';
import { listCabinets } from '@/server/cabinets';
import { getDb } from '@/server/db';
import { listFigures } from '@/server/figures';
import { listScenes } from '@/server/scenes';
import { getSettings } from '@/server/settings';

export const dynamic = 'force-dynamic';

/** 첫 화면에 필요한 데이터를 서버에서 바로 넣어 빈 화면이나 로딩 표시가 없다 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const db = await getDb();
  const initial = { figures: await listFigures(db), cabinets: await listCabinets(db), scenes: await listScenes(db), settings: await getSettings(db) };
  return <AppShell initial={initial}>{children}</AppShell>;
}
