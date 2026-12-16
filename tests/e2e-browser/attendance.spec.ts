import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  teacher: { username: string, password: string }
  courseSlug: string
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

async function openJournal(page: import('playwright/test').Page) {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(seed.teacher.username)
  await page.getByLabel(/пароль|password/i).fill(seed.teacher.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })

  await page.goto(`/courses/${seed.courseSlug}/attendance`)
  await expect(page.getByRole('heading', { name: /Журнал посещаемости/ })).toBeVisible()

  // создать занятие один раз на прогон (тесты идут подряд на одном сервере)
  if (!(await page.locator('.att-matrix select').count())) {
    await page.getByRole('button', { name: 'Новая запись' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Сохранить' }).click()
    await expect(dialog).toBeHidden()
  }
}

test('посещаемость: отметка сохраняется в таблице', async ({ page }) => {
  await openJournal(page)

  const sel = page.locator('.att-matrix select').first()
  await expect(sel).toBeVisible()
  await sel.selectOption('present')
  await expect(sel).toHaveValue('present')

  // смена статуса и заметка тоже сохраняются
  await sel.selectOption('late')
  await expect(sel).toHaveValue('late')
  const note = page.locator('.att-matrix input[placeholder="заметка"]').first()
  await expect(note).toBeVisible()
  await note.fill('опоздал на 10 минут')
  await note.blur()
  await expect(note).toHaveValue('опоздал на 10 минут')

  // после перезагрузки всё на месте
  await page.reload()
  await expect(page.locator('.att-matrix select').first()).toHaveValue('late')
  await expect(page.locator('.att-matrix input[placeholder="заметка"]').first()).toHaveValue('опоздал на 10 минут')
})

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('посещаемость: отметка сохраняется в карточке', async ({ page }) => {
    await openJournal(page)

    const card = page.locator('article').first()
    await card.getByRole('button', { name: 'Отметка посещаемости' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Опоздал' }).click()
    await expect(dialog).toBeHidden()
    await expect(card.getByRole('button', { name: 'Отметка посещаемости' })).toContainText('Опоздал')

    await page.reload()
    await expect(page.locator('article').first().getByRole('button', { name: 'Отметка посещаемости' }))
      .toContainText('Опоздал')
  })
})
