import { test, expect } from 'playwright/test'

/**
 * Smoke-проверка статической демки: mock-API в браузере,
 * без Nitro. Пароль у demo-* любой непустой.
 */

test('вход учителя и список курсов', async ({ page }) => {
  await page.goto('./')
  await expect(page).toHaveURL(/\/login/)

  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByText('Веб-разработка').first()).toBeVisible()
})

test('раздел курса открывается и показывает темы', async ({ page }) => {
  await page.goto('login')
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

test('на странице задания слева панель «Задания»', async ({ page }) => {
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await page.goto('courses/web-dev/assignments')
  await page.locator('.data-table tbody tr').first().click()
  await page.waitForLoadState('networkidle')

  const panel = page.locator('.toc-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.toc-head')).toHaveText('Задания')
  await expect(panel.locator('.toc-item').first()).toBeVisible()
})

test('композер ленты — липкая панель внизу на ширине ленты', async ({ page }) => {
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await page.goto('courses/web-dev/stream')
  const composer = page.locator('.stream-composer')
  await expect(composer).toBeVisible()
  const pos = await composer.evaluate(el => getComputedStyle(el).position)
  expect(pos).toBe('sticky')
  // ширина совпадает с карточкой поста над ним
  const [cw, pw] = await composer.evaluate((el) => {
    const post = el.previousElementSibling as HTMLElement
    return [el.getBoundingClientRect().width, post?.getBoundingClientRect().width ?? 0]
  })
  expect(Math.abs(cw - pw)).toBeLessThan(2)
})

test('посещаемость — матрица ученики × дни', async ({ page }) => {
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await page.goto('courses/web-dev/attendance')
  const matrix = page.locator('.att-matrix')
  await expect(matrix).toBeVisible()
  // строки — ученики, колонки — дни занятий
  await expect(matrix.locator('tbody tr').first().locator('td').first()).toContainText('demo-student')
  await expect(matrix.locator('thead th').nth(1)).toBeVisible()

  // выбор статуса сохраняется: сброс в «—», затем установка —
  // регрессия: отметка для ученика без marks не добавлялась
  const sel = matrix.locator('tbody tr').first().locator('td').nth(1).locator('select')
  await sel.selectOption('')
  await page.waitForTimeout(300)
  await sel.selectOption('absent')
  await expect(sel).toHaveValue('absent')
})

test('вход ученика видит только свои курсы', async ({ page }) => {
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-student')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await expect(page.getByText('Веб-разработка').first()).toBeVisible()
  // курс коллеги-учителя (алгебра) ученику недоступен
  await expect(page.getByText('Алгебра и геометрия').first()).toHaveCount(0)
})

test('вкладка «Расписание»: календарь со слотами, фильтр групп', async ({ page }) => {
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-teacher')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)

  await page.goto('courses/web-dev/schedule')
  // месяц по умолчанию: сетка 7×6, слоты из сида видны в ячейках дней
  await expect(page.locator('.sch-month')).toBeVisible()
  await expect(page.locator('.sch-slot').first()).toBeVisible()
  await expect(page.locator('.sch-slot', { hasText: '18:00' }).first()).toBeVisible()

  // неделя: 7 колонок, групповой слот помечен
  await page.getByRole('button', { name: 'Неделя' }).click()
  await expect(page.locator('.sch-wday')).toHaveCount(7)
  await expect(page.locator('.sch-slot.is-group').first()).toBeVisible()

  // фильтр по группе «Поток А» — остаются общие + её слоты
  await page.getByLabel('Фильтр по группе').selectOption({ label: 'Поток А' })
  await expect(page.locator('.sch-slot').first()).toBeVisible()

  // ученик: нет кнопки добавления слота
  await page.goto('login')
  await page.getByLabel('Логин').fill('demo-student')
  await page.getByLabel('Пароль').fill('demo')
  await page.getByRole('button', { name: 'Войти' }).click()
  await page.waitForURL(/\/$/)
  await page.goto('courses/web-dev/schedule')
  await expect(page.locator('.sch-month')).toBeVisible()
  await expect(page.locator('.sch-slot').first()).toBeVisible()
  await expect(page.getByLabel('Добавить слот')).toHaveCount(0)
})
