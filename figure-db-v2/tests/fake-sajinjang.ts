import http from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';

/** 사진장(FastAPI)의 응답 형식만 흉내 낸 서버. 모양은 사진장 폴더의 DESIGN.md에 있는 API 표를 따른다. */
export interface FakeSajinjang {
  url: string;
  /** 피규어 id마다 이어진 컷 수와 같은 캐릭터 컷 수. 없는 id는 404다 */
  figures: Record<string, { shots: number; character: number; group?: number }>;
  unshot: string[];
  /** 받은 주소들. 모두 GET이어야 한다 */
  asked: string[];
  mode: 'ok' | 'other' | 'slow' | 'moved';
  close: () => Promise<void>;
}
/** 뒤로 갈수록 오래된 컷. 점수는 오래된 것일수록 높다 */
export const fakeShot = (figure: string, i: number) => ({ id: `${figure}-${i}`, name: `DSC0${i}`, at: `2026-03-${String(28 - i).padStart(2, '0')}T14:00:00`, w: 3000, h: 2000, char: ['시험'], edited: false, raw: true, burst: null, burst_n: 1, adobe: 40 + i, ai: null, mine: null, decision: null, thumb: `/img/t/${figure}-${i}`, view: `/img/v/${figure}-${i}` });

export async function startFakeSajinjang(port = 0): Promise<FakeSajinjang> {
  const state = { figures: {}, unshot: [], asked: [], mode: 'ok' } as unknown as FakeSajinjang;
  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '';
    state.asked.push(`${req.method} ${url}`);
    const send = (v: unknown, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(v));
    if (state.mode === 'slow') return;
    if (state.mode === 'other') return send({ hello: 'world' });
    if (state.mode === 'moved') return res.writeHead(302, { Location: 'http://127.0.0.1:1/' }).end();
    if (url === '/api/figures/unshot') return send({ certain: state.unshot.map((id) => ({ id, name: id })), check: [], group_only: [] });
    const f = /^\/api\/figures\/([\w-]+)$/.exec(url)?.[1];
    if (f && state.figures[f]) {
      const { shots, character, group = 0 } = state.figures[f];
      return send({ id: f, name: f, shots, group_shots: group, last_shot_at: shots ? fakeShot(f, 0).at : null, character_photos_n: character, group_photos: [], photos: Array.from({ length: shots }, (_, i) => fakeShot(f, i)) });
    }
    const img = /^\/img\/([tv])\/[\w-]+-(\d+)$/.exec(url);
    if (img) {
      const width = img[1] === 't' ? 640 : 2048;
      const body = await sharp({ create: { width, height: Math.round((width * 2) / 3), channels: 3, background: `hsl(${(Number(img[2]) * 47) % 360}, 45%, 55%)` } }).webp().toBuffer();
      return res.writeHead(200, { 'Content-Type': 'image/webp' }).end(body);
    }
    return send({ detail: 'Not Found' }, 404);
  });
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok));
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  state.close = () => new Promise((ok) => (server.closeAllConnections(), server.close(() => ok())));
  return state;
}
