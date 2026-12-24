import { z } from 'zod';
import { dataDir, getDb } from '@/server/db';
import { fail, json, readJson, route, type Ctx } from '@/server/http';
import { saveBoxes } from '@/server/scenes';
import { boxInput } from '@/lib/validate';
export const PUT = route<Ctx<{ id: string }>>(async (req, { params }) => {
  const list = await readJson(req, z.array(boxInput).max(300, '박스는 300개까지 저장할 수 있습니다'));
  const saved = await saveBoxes(await getDb(), dataDir(), (await params).id, list);
  return saved ? json(saved) : fail('없는 사진입니다.', 404);
});
