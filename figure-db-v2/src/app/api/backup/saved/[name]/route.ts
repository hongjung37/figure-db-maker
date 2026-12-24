import { deleteSaved } from '@/server/backup';
import { dataDir } from '@/server/db';
import { json, route, type Ctx } from '@/server/http';
export const dynamic = 'force-dynamic';
export const DELETE = route<Ctx<{ name: string }>>(async (_req, { params }) => {
  await deleteSaved(dataDir(), (await params).name);
  return json({ ok: true });
});
