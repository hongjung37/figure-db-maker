import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 시험용 DB는 모두 이 폴더 아래에 만든다.
 * libSQL은 close() 뒤에도 프로세스가 끝날 때까지 파일을 놓지 않아, 윈도우에서는 테스트 안에서 지울 수 없다.
 */
export default function setup() {
  // 공백과 한글이 든 경로에서도 열려야 한다
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '피규어 db '));
  process.env.FIGURE_DB_TEST_ROOT = root;
  return () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
