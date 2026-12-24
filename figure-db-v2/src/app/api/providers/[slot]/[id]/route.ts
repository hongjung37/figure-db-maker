import { PROVIDER_SLOTS } from '@/lib/validate';
import { choices } from '@/providers';
import { fail, json, route, type Ctx } from '@/server/http';
export const dynamic = 'force-dynamic';
/** 지금 쓸 수 있는지 확인한다. 사진은 보내지 않는다. */
export const GET = route<Ctx<{ slot: string; id: string }>>(async (_req, { params }) => {
  const { slot, id } = await params;
  const known = PROVIDER_SLOTS.find((s) => s === slot);
  const p = known && choices[known].find((v) => v.id === id);
  return p ? json(p.check ? await p.check() : { ok: true }) : fail('없는 연동입니다.', 404);
});
