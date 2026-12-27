/**
 * Playwright가 켜는 시험용 서버. 사용자의 data/와 .next, 3210 포트를 쓰지 않는다.
 * v1과 사진장의 주소도 아무도 안 쓰는 포트로 돌려, 켜 둔 진짜 서버를 부르지 않는다.
 *   node scripts/e2e-server.mjs [포트]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = process.argv[2] ?? '3212';
const data = path.join('node_modules', '.tmp-e2e');
// 지우는 곳은 언제나 node_modules 안의 이 폴더 하나뿐이다
fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

const child = spawn(process.execPath, [path.join('node_modules', 'next', 'dist', 'bin', 'next'), 'dev', '-H', '127.0.0.1', '-p', port], {
  stdio: 'inherit',
  env: { ...process.env, FIGURE_DB_DATA: data, FIGURE_DB_DIST: '.next-e2e', FIGURE_DB_V1_URL: 'http://127.0.0.1:3219', FIGURE_DB_SAJINJANG_URL: 'http://127.0.0.1:3218', NEXT_TELEMETRY_DISABLED: '1' },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill());
