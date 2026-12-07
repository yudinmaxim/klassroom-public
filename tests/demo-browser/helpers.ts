import type { Page } from 'playwright/test'

/** Вход в демо под demo-* пользователем (пароль любой непустой). */
export async function demoLogin(page: Page, username = 'demo-teacher') {
  await page.goto('login')
  await page.getByLabel('Логин').fill(username)
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)
}
