import { test, expect, type Page } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  teacher: { username: string, password: string }
  student: { username: string, password: string }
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
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(user.username)
  await page.getByLabel(/пароль|password/i).fill(user.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

test('карточка сдачи раскрывается и не ломает вёрстку на мобильном', async ({ browser }) => {
  const viewport = { width: 390, height: 844 }
  const tctx = await browser.newContext({ viewport })
  const sctx = await browser.newContext({ viewport })
  const tp = await tctx.newPage()
  const sp = await sctx.newPage()

  // учитель выдаёт задание
  await login(tp, seed.teacher)
  await tp.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
  await tp.evaluate(async ({ slug, aid }) => {
    await fetch(`/api/courses/${slug}/assignments/${aid}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'published' }),
    })
  }, { slug: seed.courseSlug, aid: seed.assignmentId })

  // ученик сдаёт
  await login(sp, seed.student)
  await sp.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
  await sp.evaluate(async ({ slug, aid }) => {
    await fetch(`/api/courses/${slug}/assignments/${aid}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answer: 'Мой ответ на задание' }),
    })
  }, { slug: seed.courseSlug, aid: seed.assignmentId })

  // учитель открывает сдачу
  await tp.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
  await expect(tp.getByText(/Сдачи \(1\)/)).toBeVisible()
  const head = tp.locator('.sub-head').first()
  await head.click()
  // на мобильном тело сдачи открывается модалкой на весь экран
  const subDialog = tp.getByRole('dialog')
  await expect(subDialog).toBeVisible()
  await expect(subDialog.getByText('Ответ учащегося')).toBeVisible()
  // ничего не вылезает за экран
  const overflow = await tp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await subDialog.getByRole('button', { name: 'Закрыть' }).click()
  await expect(subDialog).toBeHidden()

  // обсуждение сдачи: открывается и закрывается по ×
  const chat = tp.getByRole('dialog')
  await tp.getByRole('button', { name: /Обсуждение/ }).first().click()
  await expect(chat).toBeVisible()
  await expect(tp).toHaveURL(/chat=/)
  await chat.getByRole('button', { name: 'Закрыть' }).click()
  await expect(chat).toBeHidden()
  await expect(tp).not.toHaveURL(/chat=/)

  // и закрывается кнопкой «Назад» браузера
  await tp.getByRole('button', { name: /Обсуждение/ }).first().click()
  await expect(chat).toBeVisible()
  await tp.goBack()
  await expect(chat).toBeHidden()

  // ведомость оценок рендерится на общем DataTable (без мобильных карточек)
  await tp.goto('/grades')
  await expect(tp.locator('table.gradebook')).toBeVisible()
  await expect(tp.locator('table.gradebook').getByText('student1').first()).toBeVisible()

  await tctx.close()
  await sctx.close()
})
