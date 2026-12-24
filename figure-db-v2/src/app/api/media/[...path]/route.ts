import fs from 'node:fs/promises';
import { dataDir } from '@/server/db';
import { fail, type Ctx } from '@/server/http';
import { mediaPath } from '@/server/media';
const TYPE: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
export async function GET(_req: Request, { params }: Ctx<{ path: string[] }>) {
  const rel = (await params).path.join('/');
  const file = mediaPath(dataDir(), rel);
  const data = file && (await fs.readFile(file).catch(() => null));
  if (!data) return fail('없는 파일입니다.', 404);
  // 파일 이름이 내용마다 새로 만들어지므로 오래 캐시해도 된다
  return new Response(new Uint8Array(data), { headers: { 'Content-Type': TYPE[rel.split('.').pop()!], 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
}
