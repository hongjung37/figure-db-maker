import path from 'node:path';
import type { NextConfig } from 'next';

/** 시험용 서버는 빌드 폴더를 따로 써서, 켜 둔 서버의 .next를 건드리지 않는다 */
const dist = process.env.FIGURE_DB_DIST;

const config: NextConfig = {
  ...(dist ? { distDir: dist, typescript: { tsconfigPath: 'tsconfig.e2e.json' } } : {}),
  // 네이티브 모듈은 번들에 넣지 않고 node_modules에서 그대로 불러온다
  serverExternalPackages: ['@libsql/client', 'libsql', 'sharp', 'yauzl', 'yazl'],
  // 상위 폴더(기존 Figure-DB)의 lockfile을 루트로 오인하지 않도록 고정
  turbopack: { root: path.resolve(process.cwd()) },
  // proxy.ts를 지나는 요청은 이 크기에서 말없이 잘린다. 사진 한도(25MB)보다 커야 한다.
  experimental: { proxyClientMaxBodySize: '30mb' },
  devIndicators: false,
  poweredByHeader: false,
};

export default config;
