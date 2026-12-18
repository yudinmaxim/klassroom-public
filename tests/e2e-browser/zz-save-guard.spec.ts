import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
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

// zz-: последний спек в прогоне, может менять сид-данные
test('сохранение задания не спрашивает «уйти без сохранения?»', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(seed.teacher.username)
  await page.getByLabel(/пароль|password/i).fill(seed.teacher.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })

  const newTitle = `ДЗ №1 ${Date.now()}`
  await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}/edit`)
  await page.getByLabel('Название').fill(newTitle)
  await page.getByRole('button', { name: 'Сохранить' }).click()

  // ушли на просмотр, без диалога «Несохранённые изменения», с новыми данными
  await expect(page).toHaveURL(/\/assignments\/[^/]+$/, { timeout: 15_000 })
  await expect(page.getByText('Несохранённые изменения')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: newTitle })).toBeVisible()
})
