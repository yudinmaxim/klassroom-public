import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  admin: { username: string, password: string }
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('поля, селекты и кнопки одной высоты', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel(/логин|username/i).fill(seed.admin.username)
    await page.getByLabel(/пароль|password/i).fill(seed.admin.password)
    await page.getByRole('button', { name: /войти|вход/i }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })

    await page.goto('/admin/users')
    await page.getByRole('button', { name: 'Фильтры' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()

    const height = async (loc: import('playwright/test').Locator) => {
      const box = await loc.boundingBox()
      return Math.round(box?.height ?? 0)
    }
    expect(await height(dialog.locator('input').first())).toBe(40)
    expect(await height(dialog.getByRole('button', { name: 'Роль' }))).toBe(40)
    expect(await height(dialog.getByRole('button', { name: 'Готово' }))).toBe(40)
  })
})
