import { Readable } from 'node:stream';
import type { ReadableStream as NodeStream } from 'node:stream/web';
import { refusal } from '@/lib/origin';
import { openSaved, stageBackup } from '@/server/backup';
import { dataDir, getDb } from '@/server/db';
import { fail, json, route } from '@/server/http';
export const dynamic = 'force-dynamic';
/** 본문은 zip 그대로. ?saved=이름이면 복원 직전에 저장해 둔 것을 쓴다. 지금 데이터는 바꾸지 않는다. */
export const POST = route(async (req) => {
  // 이 경로만 proxy.ts를 거치지 않는다
  const no = refusal(req.method, req.headers);
  if (no) return fail(no, 403);
  const saved = new URL(req.url).searchParams.get('saved');
  if (!saved && !req.body) return fail('백업 파일을 골라 주세요.');
  const input = saved ? await openSaved(dataDir(), saved) : Readable.fromWeb(req.body as NodeStream);
  return json(await stageBackup(await getDb(), dataDir(), input));
});
