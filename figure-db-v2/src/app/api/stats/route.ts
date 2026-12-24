import { addMonths, todayISO } from '@/lib/domain';
import { computeStats, monthlyTimeline } from '@/lib/stats';
import { getDb } from '@/server/db';
import { listFigures } from '@/server/figures';
import { json, route } from '@/server/http';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const all = await listFigures(await getDb());
  const today = todayISO();
  return json({ ...computeStats(all, today), months: monthlyTimeline(all, addMonths(today.slice(0, 7), -11), 18) });
});
