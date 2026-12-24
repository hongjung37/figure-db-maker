import { PROVIDER_SLOTS, settingsInput } from '@/lib/validate';
import { choices } from '@/providers';
import { getDb } from '@/server/db';
import { setMeta } from '@/server/figures';
import { fail, json, readJson, route } from '@/server/http';
import { getSettings } from '@/server/settings';
export const dynamic = 'force-dynamic';
export const GET = route(async () => json(await getSettings(await getDb())));
export const PUT = route(async (req) => {
  const patch = await readJson(req, settingsInput);
  for (const slot of PROVIDER_SLOTS) if (patch[slot] && !choices[slot].some((p) => p.id === patch[slot])) return fail('고를 수 없는 연동입니다.', 422);
  const db = await getDb();
  const next = { ...(await getSettings(db)), ...patch };
  await setMeta(db, 'settings', next);
  return json(next);
});
