import { defineConfig } from 'playwright/test'

/**
 * Browser E2E: поднимает собранное приложение через tests/e2e-server.mjs
 * (сидит данные через API) и гоняет UI-сценарии.
 *
 * Запуск на хосте (hostrunner / локально с браузерами playwright):
 *   npm run build && npx playwright test
 */
export default defineConfig({
  testDir: './tests/e2e-browser',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4899',
    locale: 'ru-RU',
  },
  webServer: {
    command: 'node tests/e2e-server.mjs',
    url: 'http://127.0.0.1:4899/api/setup',
    reuseExistingServer: false,
    timeout: 60_000,
    env: { E2E_PORT: '4899' },
  },
})
