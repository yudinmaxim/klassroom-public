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
    // DEMO_BASE повторяет DEMO_BASE_URL сборки (по умолчанию — корень)
    baseURL: `http://127.0.0.1:4898${process.env.DEMO_BASE ?? ''}/`,
    locale: 'ru-RU',
  },
  webServer: {
    command: 'node tests/demo-server.mjs',
    url: `http://127.0.0.1:4898${process.env.DEMO_BASE ?? ''}/`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { DEMO_PORT: '4898', DEMO_BASE: process.env.DEMO_BASE ?? '' },
  },
})
