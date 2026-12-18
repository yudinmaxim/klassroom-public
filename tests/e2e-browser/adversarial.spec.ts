import { test, expect, type Page } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  teacher: { username: string, password: string }
  student: { username: string, password: string }
  courseSlug: string
  assignmentId: string
  materialSlug: string
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

async function login(page: Page, user: { username: string, password: string }) {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(user.username)
  await page.getByLabel(/пароль|password/i).fill(user.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

test.describe('пытаемся сломать', () => {
  test('ученик не получает данные админки', async ({ page }) => {
    await login(page, seed.student)
    const status = await page.evaluate(async () => (await fetch('/api/users')).status)
    expect(status).toBe(403)

    await page.goto('/admin/users')
    // список аккаунтов не отрисовался, видна ошибка доступа
    await expect(page.locator('.data-table')).toHaveCount(0)
    await expect(page.locator('.error').first()).toBeVisible()
  })

  test('ученик не попадает в редактор задания', async ({ page }) => {
    await login(page, seed.student)
    await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}/edit`)
    await expect(page.getByRole('heading', { name: 'Редактирование задания' })).toHaveCount(0)
  })

  test('мусорный deep-link модалки не роняет страницу', async ({ page }) => {
    await login(page, seed.teacher)
    await page.goto(`/courses/${seed.courseSlug}/topics/${seed.materialSlug}?quizEdit=nope`)
    await expect(page.getByRole('heading', { name: /Тема: уравнения/ })).toBeVisible()
    // конструктор открылся с несуществующим id и показал ошибку, а не белый экран
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText(/не найдена|не удалось загрузить проверку/i)).toBeVisible()
  })

  test('повторное сообщение в ленте блокируется таймером', async ({ page }) => {
    // ученик: в других спеках он в ленту не пишет, лимит сервера не занят
    await login(page, seed.student)
    await page.goto(`/courses/${seed.courseSlug}/stream`)

    await page.getByPlaceholder('Сообщение для курса…').fill('атакующее сообщение')
    await page.getByRole('button', { name: 'Отправить' }).click()
    await expect(page.getByText('атакующее сообщение')).toBeVisible()

    // второй раз сразу нельзя: кнопка заблокирована и тикает таймер
    await page.getByPlaceholder('Сообщение для курса…').fill('второе сообщение')
    await expect(page.getByRole('button', { name: 'Отправить' })).toBeDisabled()
    await expect(page.getByText(/Следующее сообщение можно отправить через/)).toBeVisible()
  })
})
