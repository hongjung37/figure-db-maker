import { z } from 'zod';
import { discardStaged, restoreStaged, reviewStaged } from '@/server/backup';
import { dataDir, getDb } from '@/server/db';
import { json, readJson, route, type Ctx } from '@/server/http';
export const dynamic = 'force-dynamic';
type C = Ctx<{ token: string }>;
/** 확인해 둔 백업을 지금 상태와 다시 견준다 */
export const GET = route<C>(async (_req, { params }) => json(await reviewStaged(await getDb(), dataDir(), (await params).token)));
export const POST = route<C>(async (req, { params }) => {
  const { fingerprint } = await readJson(req, z.object({ fingerprint: z.string().max(64) }));
  return json(await restoreStaged(await getDb(), dataDir(), (await params).token, fingerprint));
});
export const DELETE = route<C>(async (_req, { params }) => {
  await discardStaged(dataDir(), (await params).token);
  return json({ ok: true });
});
