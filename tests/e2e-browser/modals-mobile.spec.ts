import { test, expect, type Page } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  admin: { username: string, password: string }
  teacher: { username: string, password: string }
  courseSlug: string
  assignmentId: string
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

async function login(page: Page, user: { username: string, password: string }) {
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(user.username)
  await page.getByLabel(/пароль|password/i).fill(user.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

/** Модалка целиком в экране и страница без горизонтального скролла. */
async function checkDialog(page: Page) {
  const dialog = page.getByRole('dialog').last()
  await expect(dialog).toBeVisible()
  // модалки выезжают с анимацией ~0.2s — меряем после неё
  await page.waitForTimeout(300)
  const box = await dialog.boundingBox()
  const vp = page.viewportSize()!
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(-1)
  expect(box!.y).toBeGreaterThanOrEqual(-1)
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width + 1)
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 1)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
}

test.describe('modals on 320px', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })

  test('модалки не вылезают за экран', async ({ page }) => {
    await login(page, seed.teacher)

    // посещаемость: запись журнала
    await page.goto(`/courses/${seed.courseSlug}/attendance`)
    await page.getByRole('button', { name: 'Новая запись' }).click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click()

    // посещаемость: выбор отметки в карточке
    await page.getByRole('button', { name: 'Новая запись' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click()
    await page.locator('article').first().getByRole('button', { name: 'Отметка посещаемости' }).first().click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click()

    // группы: создание
    await page.goto(`/courses/${seed.courseSlug}/groups`)
    await page.getByRole('button', { name: 'Создать группу' }).click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click()

    // задание: выдача
    await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
    await page.getByRole('button', { name: 'Действия с заданием' }).click()
    await page.getByRole('menu').getByRole('button', { name: 'Выдать задание' }).click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена' }).click()

    // админка: фильтры и QR
    await login(page, seed.admin)
    await page.goto('/admin/users')
    await page.getByRole('button', { name: 'Фильтры' }).click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Готово' }).click()
    await page.getByRole('button', { name: 'QR-вход' }).first().click()
    await checkDialog(page)
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click()
  })
})
