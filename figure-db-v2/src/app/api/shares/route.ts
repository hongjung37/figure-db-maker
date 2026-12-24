import { shareInput } from '@/lib/validate';
import { getDb } from '@/server/db';
import { json, readJson, route } from '@/server/http';
import { createShare, listShares } from '@/server/shares';
export const dynamic = 'force-dynamic';
export const GET = route(async () => json(await listShares(await getDb())));
export const POST = route(async (req) => json({ id: await createShare(await getDb(), await readJson(req, shareInput)) }, 201));
