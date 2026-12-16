import { test, expect } from 'playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

interface Seed {
  teacher: { username: string, password: string }
  courseSlug: string
  student: { username: string }
}

let seed: Seed

test.beforeAll(() => {
  seed = JSON.parse(
    readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../.e2e-seed.json'), 'utf8'),
  ) as Seed
})

test('группа: создание, добавление и удаление участника', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel(/логин|username/i).fill(seed.teacher.username)
  await page.getByLabel(/пароль|password/i).fill(seed.teacher.password)
  await page.getByRole('button', { name: /войти|вход/i }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })

  // создаём группу из списка
  await page.goto(`/courses/${seed.courseSlug}/groups`)
  await page.getByRole('button', { name: 'Создать группу' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByPlaceholder('Например: Сильные').fill('Тестовая группа')
  await dialog.getByRole('button', { name: 'Создать' }).click()
  await page.waitForURL(/\/groups\/[^/]+$/, { timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'Тестовая группа' })).toBeVisible()

  // [+] в заголовке секции участников добавляет ученика
  await page.getByRole('button', { name: 'Добавить участника' }).click()
  await page.getByRole('button', { name: new RegExp(seed.student.username) }).first().click()
  await expect(page.getByRole('cell', { name: seed.student.username }).first()).toBeVisible()

  // и убирает
  await page.getByRole('button', { name: 'Убрать' }).first().click()
  await expect(page.getByText('В группе пока никого нет.')).toBeVisible()

  // действия группы спрятаны в меню рядом с заголовком
  await page.getByRole('button', { name: 'Действия с группой' }).click()
  await expect(page.getByRole('menu').getByRole('button', { name: 'Редактировать' })).toBeVisible()
  await expect(page.getByRole('menu').getByRole('button', { name: 'Удалить группу' })).toBeVisible()
})
