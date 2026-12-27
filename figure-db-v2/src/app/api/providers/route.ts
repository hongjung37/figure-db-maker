import { PROVIDER_SLOTS } from '@/lib/validate';
import { choices, pickIdentify, pickMatting, pickPhotos, pickVision, providers } from '@/providers';
import { getDb } from '@/server/db';
import { json, route } from '@/server/http';
import { getSettings } from '@/server/settings';
export const dynamic = 'force-dynamic';
/** 고를 수 있는 자리는 지금 고른 것과 목록을, 나머지는 지금 쓰는 것만 준다 */
export const GET = route(async () => {
  const s = await getSettings(await getDb());
  const now = { vision: pickVision(s.vision).id, matting: pickMatting(s.matting).id, identify: pickIdentify(s.identify)?.id ?? '', photos: pickPhotos(s.photos)?.id ?? '' };
  return json([
    ...PROVIDER_SLOTS.map((slot) => ({ slot, id: now[slot], options: choices[slot].map((v) => ({ id: v.id, name: v.name, about: v.about, remote: !!v.check })) })),
    ...Object.entries(providers).map(([slot, p]) => ({ slot, id: p.id, name: p.name })),
  ]);
});
