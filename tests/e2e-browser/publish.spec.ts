import { test, expect } from 'playwright/test'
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

// seed-файл создаёт webServer (tests/e2e-server.mjs) — читаем лениво,
// на этапе коллекции его ещё нет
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

test('выдача задания через модалку не падает с "Задание не найдено"', async ({ page }) => {
  await login(page, seed.teacher.username, seed.teacher.password)

  await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
  // страница задания открылась
  await expect(page.getByText('ДЗ №1').first()).toBeVisible()

  // открываем модалку выдачи из меню действий — раньше здесь был 404 из-за неправильного prop
  await page.getByRole('button', { name: 'Действия с заданием' }).click()
  await page.getByRole('menu').getByRole('button', { name: 'Выдать задание' }).click()
  const modal = page.locator('.modal, [role="dialog"]').first()
  await expect(modal).toBeVisible()

  // модалка загрузила данные: нет ошибки «Задание не найдено», виден выбор аудитории
  await expect(page.getByText('Задание не найдено')).toHaveCount(0)
  await expect(page.getByText('Всем ученикам курса')).toBeVisible()

  // выдаём (кнопка сабмита внутри диалога — на странице тоже есть «Выдать»)
  await page.getByRole('dialog', { name: 'Выдать задание' })
    .getByRole('button', { name: 'Выдать', exact: true }).click()
  await expect(modal).toHaveCount(0, { timeout: 15_000 })
})

test('ученик видит выданное задание и может сдать', async ({ page }) => {
  await login(page, seed.student.username, seed.student.password)

  await page.goto(`/courses/${seed.courseSlug}/assignments`)
  await expect(page.getByText('ДЗ №1').first()).toBeVisible()

  await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
  await expect(page.getByText('Решите.').first()).toBeVisible({ timeout: 10_000 })

  // сдаём через API в контексте страницы (UI-редактор md-editor-v3 —
  // отдельный e2e на редакторы; здесь проверяем, что результат виден в UI)
  const sub = await page.evaluate(async ({ course, aid }) => {
    const res = await fetch(`/api/courses/${course}/assignments/${aid}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answer: '# Решение\n\nОтвет из браузерного теста.' }),
    })
    return { status: res.status, data: await res.json().catch(() => null) }
  }, { course: seed.courseSlug, aid: seed.assignmentId })
  expect(sub.status).toBe(200)

  // после сдачи UI показывает статус сдачи
  await page.reload()
  await expect(page.getByText(/сдан|submitted/i).first()).toBeVisible({ timeout: 10_000 })
})

test('квиз открывается модалкой из темы', async ({ page }) => {
  await login(page, seed.teacher.username, seed.teacher.password)

  // создаём квиз через API-уровень UI не требуется — сидим минимальный квиз через fetch в контексте страницы
  const quiz = await page.evaluate(async ({ course, material }) => {
    const res = await fetch(`/api/courses/${course}/topics/${material}/quizzes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Проверка',
        questions: [{
          id: 'q1', type: 'single', prompt: '2+2?', points: 1,
          options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }],
          correct: 'b',
        }],
      }),
    })
    return res.json()
  }, { course: seed.courseSlug, material: seed.materialSlug })
  expect(quiz.quiz?.id).toBeTruthy()

  await page.goto(`/courses/${seed.courseSlug}/topics/${seed.materialSlug}`)
  // блок «Закрепление материала» → клик по проверке открывает модалку
  await page.getByText('Проверка').first().click()
  await expect(page.getByText('2+2?')).toBeVisible({ timeout: 10_000 })
})
