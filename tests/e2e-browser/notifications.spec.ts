import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  teacher: { username: string, password: string }
  student: { username: string, password: string }
  courseSlug: string
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

async function login(page: import('playwright/test').Page, username: string, password: string) {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(username)
  await page.getByLabel(/пароль|password/i).fill(password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

test('автор не получает уведомление о своём сообщении, а остальные получают', async ({ browser }) => {
  const baseURL = 'http://127.0.0.1:4899'
  const teacherCtx = await browser.newContext({ baseURL })
  const studentCtx = await browser.newContext({ baseURL })
  const teacher = await teacherCtx.newPage()
  const student = await studentCtx.newPage()

  await login(teacher, seed.teacher.username, seed.teacher.password)
  await login(student, seed.student.username, seed.student.password)
  await teacher.goto(`/courses/${seed.courseSlug}/stream`)
  await student.goto(`/courses/${seed.courseSlug}/stream`)

  await teacher.getByPlaceholder('Сообщение для курса…').fill('проверка уведомлений')
  await teacher.getByRole('button', { name: 'Отправить' }).click()

  // ученику уведомление приходит
  await expect(student.locator('.toast', { hasText: 'Новое в ленте' })).toBeVisible({ timeout: 10_000 })
  // автору о своём же сообщении — нет
  await teacher.waitForTimeout(1_500)
  expect(await teacher.locator('.toast').count()).toBe(0)

  await teacherCtx.close()
  await studentCtx.close()
})
