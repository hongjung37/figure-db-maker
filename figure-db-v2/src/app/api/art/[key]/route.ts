import { renderArt } from '@/lib/art';
import { fail, type Ctx } from '@/server/http';
export async function GET(_req: Request, { params }: Ctx<{ key: string }>) {
  const svg = renderArt((await params).key);
  if (!svg) return fail('없는 그림입니다.', 404);
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
}
