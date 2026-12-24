import fs from 'node:fs/promises';
import { dataDir, getDb } from '@/server/db';
import { detectWithFallback } from '@/server/detect';
import { fail, route, type Ctx } from '@/server/http';
import { mediaPath } from '@/server/media';
import { getScene } from '@/server/scenes';
import { getSettings } from '@/server/settings';

/**
 * 한 줄에 JSON 하나씩(NDJSON) 진행 단계를 흘려보내고, 마지막 줄에 박스를 담는다. 저장은 하지 않는다.
 * 고른 탐지기를 쓸 수 없으면 fallback 줄로 이유를 알리고 기본 탐지기로 이어 간다.
 */
export const POST = route<Ctx<{ id: string }>>(async (req, { params }) => {
  const scene = await getScene(await getDb(), (await params).id);
  const file = scene && mediaPath(dataDir(), scene.image);
  if (!scene || !file) return fail('없는 사진입니다.', 404);
  const image = await fs.readFile(file).catch(() => null);
  if (!image) return fail('사진 파일이 data 폴더에서 사라졌습니다. 다시 올려 주세요.', 410);
  const { vision } = await getSettings(await getDb());
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const send = (v: unknown) => ctrl.enqueue(enc.encode(JSON.stringify(v) + '\n'));
      try {
        for await (const e of detectWithFallback(vision, image, scene)) {
          if (req.signal.aborted) break;
          send(e);
        }
      } catch (e) {
        if (!req.signal.aborted) {
          console.error(e);
          send({ type: 'error', message: '탐지에 실패했습니다. 박스를 직접 그려 주세요.' });
        }
      }
      try {
        ctrl.close();
      } catch {
        /* 사용자가 중단해 이미 닫힘 */
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' } });
});
