import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';

/** v1 FastAPI의 응답 형식만 흉내 낸 서버. 모델도 외부 요청도 없다. backend/app/main.py의 저장 없는 API를 따른다. */
export interface FakeV1 {
  url: string;
  /** 사진을 받은 경로와 함께 온 값 */
  sent: { path: string; form: string }[];
  /** 저장하는 경로를 부르면 늘어난다. v2는 쓰지 않아야 한다 */
  stored: number;
  mode: 'ok' | 'fail' | 'old';
  title: string;
  keys: string[];
  /** 배경 지우기 결과를 전부 투명하게 */
  blank: boolean;
  close: () => Promise<void>;
}
export async function startFakeV1(port = 0): Promise<FakeV1> {
  const state = { sent: [], stored: 0, mode: 'ok', title: 'Figure-DB MVP API', keys: ['gemini'], blank: false } as unknown as FakeV1;
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const send = (v: unknown, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    const png = (b: Buffer) => res.writeHead(200, { 'Content-Type': 'image/png' }).end(b);
    const url = req.url ?? '';
    const paths = { '/api/scenes': {}, ...(state.mode === 'old' ? {} : { '/api/detect': {}, '/api/matting': {}, '/api/identify': {} }) };
    if (url === '/openapi.json') return send({ info: { title: state.title }, paths });
    if (url === '/api/capabilities') return send({ api_version: 2, identify_providers: state.keys });
    if (url === '/thumb.png') return png(await sharp({ create: { width: 300, height: 400, channels: 3, background: '#3060a0' } }).png().toBuffer());
    if (url.startsWith('/api/scenes')) return state.stored++, send([]);
    if (req.method === 'POST' && url in paths) {
      state.sent.push({ path: url, form: [...body.toString('latin1').matchAll(/name="(\w+)"\r\n\r\n([^\r]*)/g)].map((m) => `${m[1]}=${m[2]}`).join('&') });
      if (state.mode === 'fail') return send({ detail: 'CUDA out of memory' }, 500);
      if (url === '/api/detect') return send({ width: 1000, height: 500, box_threshold: 0.28, boxes: [{ box: [100, 50, 300, 450], score: 0.62, label: 'anime figure', printed: false }, { box: [600, 100, 700, 400], score: 0.41, label: 'doll', printed: null }, { box: [800, 20, 950, 200], score: 0.35, label: 'anime figure', printed: true }] });
      if (url === '/api/matting') return png(await sharp({ create: { width: 200, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(state.blank ? [] : [{ input: Buffer.from('<svg width="80" height="200"><ellipse cx="40" cy="100" rx="40" ry="100" fill="#c03050"/></svg>'), left: 60, top: 50 }]).png().toBuffer());
      return send({
        candidates: [
          { title: '시험 제품 1/7 완성품', url: 'https://example.com/item/1', source_domain: 'example.com', thumbnail: `${state.url}/thumb.png`, score: 100, inferred_type: '스케일피규어', character_ko: '시험이', series_ko: '시험 작품', provider: 'gemini' },
          { title: '넨도로이드 시험이', url: 'javascript:alert(1)', source_domain: '', thumbnail: null, score: 90, inferred_type: '넨도로이드', character_ko: '시험이', series_ko: '', provider: 'gemini' },
          { title: '', url: '', thumbnail: null },
        ],
        errors: {},
      });
    }
    return send({ detail: 'Not Found' }, 404);
  });
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () => new Promise((ok) => (server.closeAllConnections(), server.close(() => ok())));
  return state;
}
