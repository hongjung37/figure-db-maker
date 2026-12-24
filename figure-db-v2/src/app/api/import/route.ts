import { z } from 'zod';
import { figureCreate } from '@/lib/validate';
import { getDb } from '@/server/db';
import { createFigures } from '@/server/figures';
import { json, readJson, route } from '@/server/http';
/** 매핑과 해석은 화면에서 끝내고, 여기서는 다시 검증한 뒤 한 번에 넣는다. 하나라도 틀리면 아무것도 넣지 않는다. */
export const POST = route(async (req) => {
  const { items } = await readJson(req, z.object({ items: z.array(figureCreate).min(1, '가져올 항목이 없습니다').max(5000, '한 번에 5,000개까지 가져올 수 있습니다') }));
  const ids = await createFigures(await getDb(), items);
  return json({ created: ids.length, ids }, 201);
});
