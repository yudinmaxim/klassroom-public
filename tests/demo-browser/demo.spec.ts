import { test, expect } from 'playwright/test'

/**
 * Smoke-проверка статической демки: mock-API в браузере,
 * без Nitro. Пароль у demo-* любой непустой.
 */

test('вход учителя и список курсов', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)

  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('Веб-разработка').first()).toBeVisible()
})

test('раздел курса открывается и показывает темы', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await page.getByText('Веб-разработка').first().click()
  await page.waitForLoadState('networkidle')

  // любая из вкладок курса должна отрендериться без ошибок API
  await expect(page.locator('.course-page').first()).toBeVisible()
  await expect(page.locator('.course-content').first()).toBeVisible()
  // вкладка «Темы» показывает материалы из mock-API
  await page.getByRole('link', { name: 'Темы' }).click()
  await expect(page.getByText('Как устроен интернет').first()).toBeVisible()
})

test('вход ученика видит только свои курсы', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Логин').fill('demo-student')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await expect(page.getByText('Веб-разработка').first()).toBeVisible()
  // курс коллеги-учителя (алгебра) ученику недоступен
  await expect(page.getByText('Алгебра и геометрия').first()).toHaveCount(0)
})
