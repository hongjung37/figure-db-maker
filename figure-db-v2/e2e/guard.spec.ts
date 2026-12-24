import http from 'node:http';
import { expect, test } from '@playwright/test';

/** 주소는 그대로 두고 Host만 바꿔 부른다. 브라우저에서는 다른 사이트가 자기 이름을 127.0.0.1로 돌려놓은 경우다 */
const ask = (base: string, path: string, host: string, method = 'GET') =>
  new Promise<{ status: number; body: string }>((done, fail) => {
    const req = http.request(new URL(path, base), { method, headers: { host, origin: `http://${host}`, 'content-type': 'application/json' } }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (d) => (body += d)).on('end', () => done({ status: res.statusCode!, body }));
    });
    req.on('error', fail).end(method === 'GET' ? undefined : JSON.stringify({ name: '속임수' }));
  });

test('다른 이름으로 들어온 요청은 화면도 API도 읽지 못하고, 쓰지도 못한다', async ({ request, baseURL }) => {
  const { host, port } = new URL(baseURL!);
  const [f] = await (await request.get('/api/figures')).json();
  // 제대로 된 주소에서는 화면에도 데이터가 실려 온다
  expect((await ask(baseURL!, '/collection', host)).body).toContain(f.id);
  expect((await ask(baseURL!, '/api/figures', `localhost:${port}`)).status).toBe(200);
  const paths = ['/', '/collection', '/api/figures', '/api/backup/file', `/api/media/${f.image ?? 'x'}`];
  for (const path of paths) {
    const r = await ask(baseURL!, path, `evil.test:${port}`);
    expect(r.status, path).toBe(403);
    expect(r.body, path).not.toContain(f.id);
  }
  for (const path of ['/api/figures', '/api/backup/inspect']) expect((await ask(baseURL!, path, `evil.test:${port}`, 'POST')).status, path).toBe(403);
  expect((await (await request.get('/api/figures')).json()).some((x: { name: string }) => x.name === '속임수')).toBe(false);
});
