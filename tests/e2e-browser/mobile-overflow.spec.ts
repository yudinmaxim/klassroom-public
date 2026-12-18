import { test, expect, type Page } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  admin: { username: string, password: string }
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
  await page.context().clearCookies()
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(user.username)
  await page.getByLabel(/пароль|password/i).fill(user.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
}

/** Нет горизонтального скролла всей страницы (внутренние .table-scroll не в счёт). */
async function expectNoPageOverflow(page: Page, path: string) {
  await page.goto(path)
  await page.waitForTimeout(700)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (overflow > 1) {
    const offenders = await page.evaluate(() => {
      const out: string[] = []
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect()
        if (r.right > window.innerWidth + 1) {
          const cls = typeof el.className === 'string' ? el.className : ''
          out.push(`${el.tagName}.${cls.slice(0, 90)} right=${Math.round(r.right)} w=${Math.round(r.width)}`)
        }
      }
      return out.slice(0, 15)
    })
    console.log(`OVERFLOW ${path} (${overflow}):\n${offenders.join('\n')}`)
  }
  expect(overflow, `переполнение на ${path}`).toBeLessThanOrEqual(1)
}

test.describe('320px: страницы не вылезают по ширине', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true })

  test('страницы учителя', async ({ page }) => {
    await login(page, seed.teacher)
    const c = `/courses/${seed.courseSlug}`
    for (const path of [
      '/',
      '/stream',
      '/grades',
      c,
      `${c}/topics`,
      `${c}/topics/${seed.materialSlug}`,
      `${c}/topics/${seed.materialSlug}/edit`,
      `${c}/topics/new`,
      `${c}/assignments`,
      `${c}/assignments/${seed.assignmentId}`,
      `${c}/assignments/${seed.assignmentId}/edit`,
      `${c}/assignments/new`,
      `${c}/stream`,
      `${c}/schedule`,
      `${c}/students`,
      `${c}/groups`,
      `${c}/attendance`,
    ]) {
      await expectNoPageOverflow(page, path)
    }
  })

  test('страницы админа', async ({ page }) => {
    await login(page, seed.admin)
    for (const path of ['/admin/users', '/admin/roles']) {
      await expectNoPageOverflow(page, path)
    }
  })

  test('страницы ученика', async ({ page }) => {
    // выдаём задание, чтобы ученик видел реальные страницы, а не 404
    await login(page, seed.teacher)
    await page.goto(`/courses/${seed.courseSlug}/assignments/${seed.assignmentId}`)
    await page.evaluate(async ({ slug, aid }) => {
      await fetch(`/api/courses/${slug}/assignments/${aid}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'published' }),
      })
    }, { slug: seed.courseSlug, aid: seed.assignmentId })

    await login(page, seed.student)
    const c = `/courses/${seed.courseSlug}`
    for (const path of [
      '/stream',
      '/grades',
      c,
      `${c}/stream`,
      `${c}/topics/${seed.materialSlug}`,
      `${c}/assignments/${seed.assignmentId}`,
    ]) {
      await expectNoPageOverflow(page, path)
    }
  })

  test('вход и QR-страница входа', async ({ page }) => {
    await page.context().clearCookies()
    for (const path of ['/login', '/login/qr?t=deadbeef']) {
      await expectNoPageOverflow(page, path)
    }
  })
})
