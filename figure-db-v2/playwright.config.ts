import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 3212);

/**
 * 시험용 데이터 폴더와 빌드 폴더로 따로 켠 서버에서 돈다(scripts/e2e-server.mjs).
 * 윈도우에서는 이미 깔려 있는 Edge를 써서 브라우저를 내려받지 않는다. 다른 브라우저는 E2E_CHANNEL로 고른다.
 */
const channel = process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 40_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, locale: 'ko-KR', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', testIgnore: /mobile|backup/, use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: /mobile/, use: { ...devices['Pixel 7'], channel, viewport: { width: 390, height: 844 } } },
    // 복원은 DB 전체를 바꾸므로 다른 시험이 끝난 뒤에 돈다. 이것만 돌리려면 --project=backup --no-deps
    { name: 'backup', testMatch: /backup/, dependencies: ['desktop', 'mobile'], fullyParallel: false, use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 900 } } },
  ],
  webServer: { command: `node scripts/e2e-server.mjs ${PORT}`, url: `http://127.0.0.1:${PORT}/api/health`, timeout: 120_000, reuseExistingServer: false },
});
