import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  student: { username: string, password: string }
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

test('неверный пароль не пускает, верный — пускает, выход возвращает на /login', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(seed.student.username)
  await page.getByLabel(/пароль|password/i).fill('wrong-password-1')
  await page.getByRole('button', { name: /войти|вход/i }).click()
  // остаёмся на /login и видна ошибка
  await expect(page).toHaveURL(/\/login/, { timeout: 10_000 })
  await expect(page.getByText(/неверн|ошибк|incorrect|invalid/i).first()).toBeVisible({ timeout: 5_000 })

  // верный пароль
  await page.getByLabel(/пароль|password/i).fill(seed.student.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
  await expect(page.getByText(seed.student.username).first()).toBeVisible({ timeout: 10_000 })

  // выход
  await page.getByRole('button', { name: 'Выйти' }).click()
  await page.waitForURL(/\/login/, { timeout: 15_000 })
  // анонимный заход на главную редиректит на логин
  await page.goto('/')
  await page.waitForURL(/\/login/, { timeout: 15_000 })
})
