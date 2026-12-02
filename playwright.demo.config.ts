import { defineConfig } from 'playwright/test'

/**
 * Демо-режим: статическая сборка `DEMO=1 nuxt generate` (.output/public)
 * + клиентский mock-API. Проверяем, что SPA поднимается и ходит по экранам.
 *
 * Запуск: npm run demo && npx playwright test --config=playwright.demo.config.ts
 */
export default defineConfig({
  testDir: './tests/demo-browser',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4898',
    locale: 'ru-RU',
  },
  webServer: {
    command: 'node tests/demo-server.mjs',
    url: 'http://127.0.0.1:4898/',
    reuseExistingServer: false,
    timeout: 30_000,
    env: { DEMO_PORT: '4898' },
  },
})
