import { defineConfig } from 'playwright/test'

/**
 * То же, что playwright.demo.config.ts, но с baseURL как у GitHub Pages
 * (/klassroom-public/) — проверяет, что fetch-перехватчик корректно
 * срезает префикс деплоя перед /api/*.
 *
 * Требует сборки: DEMO=1 DEMO_BASE_URL=/klassroom-public/ npx nuxt generate
 */
export default defineConfig({
  testDir: './tests/demo-browser',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4898/klassroom-public/',
    locale: 'ru-RU',
  },
  webServer: {
    command: 'node tests/demo-server.mjs',
    url: 'http://127.0.0.1:4898/klassroom-public/',
    reuseExistingServer: false,
    timeout: 30_000,
    env: { DEMO_PORT: '4898', DEMO_BASE: '/klassroom-public' },
  },
})
