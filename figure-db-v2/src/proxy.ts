import { NextResponse, type NextRequest } from 'next/server';
import { FOREIGN, isForeign } from '@/lib/origin';

/** 다른 사이트가 이 로컬 서버에 몰래 쓰기 요청을 보내는 것을 막는다 */
export function proxy(req: NextRequest) {
  if (req.method === 'GET' || req.method === 'HEAD') return NextResponse.next();
  if (isForeign(req.headers)) return NextResponse.json({ error: FOREIGN }, { status: 403 });
  return NextResponse.next();
}

// 여기를 지나는 요청은 본문이 메모리에 쌓이고 정해진 크기에서 잘린다.
// 몇 GB일 수 있는 백업 올리기만 빼고, 그 라우트가 isForeign을 직접 확인한다.
export const config = { matcher: '/api/((?!backup/inspect$).*)' };
