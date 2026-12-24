import { NextResponse, type NextRequest } from 'next/server';
import { refusal } from '@/lib/origin';

/** 다른 사이트가 이 로컬 서버에 몰래 쓰거나, 주소를 속여 읽어 가는 것을 막는다 */
export function proxy(req: NextRequest) {
  const error = refusal(req.method, req.headers);
  return error ? NextResponse.json({ error }, { status: 403 }) : NextResponse.next();
}

// 화면에도 데이터가 함께 실려 나가므로 API뿐 아니라 모든 주소를 본다. 데이터가 없는 Next의 정적 파일만 뺀다.
// 여기를 지나는 요청은 본문이 메모리에 쌓이고 정해진 크기에서 잘린다.
// 몇 GB일 수 있는 백업 올리기도 빼고, 그 라우트가 refusal을 직접 확인한다.
export const config = { matcher: '/((?!_next/static/|_next/webpack-hmr|api/backup/inspect$).*)' };
