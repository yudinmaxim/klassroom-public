#!/usr/bin/env node
/**
 * E2E-смоук: поднимает собранное приложение (.output/server/index.mjs)
 * на временных данных и прогоняет реальный HTTP-сценарий:
 * setup → логин → курс → тема → задание → выдача → сдача → оценка.
 *
 * Требует `npm run build` перед запуском (или npm run test:e2e).
 * Ничего не пишет в репозиторий: все данные — в mkdtemp-каталоге.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PORT = 4899
const BASE = `http://127.0.0.1:${PORT}`
const SECRET = 'e2e-setup-secret'

let workdir = ''
let server = null
let passed = 0

function ok(name) {
  passed++
  console.log(`  ✔ ${name}`)
}

/** Клиент с cookie-джаром. */
function client() {
  const jar = new Map()
  return async function req(method, path, body, extra) {
    const headers = { ...extra }
    if (jar.size) headers.cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData
    if (body !== undefined && !isForm) headers['content-type'] = 'application/json'
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      redirect: 'manual',
    })
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';')
      const idx = pair.indexOf('=')
      const name = pair.slice(0, idx).trim()
      const value = pair.slice(idx + 1).trim()
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(sc)) jar.delete(name)
      else jar.set(name, value)
    }
    const text = await res.text()
    let data
    try { data = JSON.parse(text) } catch { data = text }
    return { status: res.status, data, headers: res.headers }
  }
}

async function waitReady(timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/setup`)
      if (res.status === 200) return
    } catch { /* ещё не поднялся */ }
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error('Сервер не поднялся за ' + timeoutMs + 'ms')
}

async function main() {
  workdir = await mkdtemp(join(tmpdir(), 'klassroom-e2e-'))
  for (const d of ['content', 'users', 'roles', 'qr-tokens']) {
    await import('node:fs/promises').then(fs => fs.mkdir(join(workdir, d), { recursive: true }))
  }

  server = spawn(process.execPath, [join(root, '.output/server/index.mjs')], {
    cwd: workdir,
    env: {
      ...process.env,
      NITRO_PORT: String(PORT),
      NITRO_HOST: '127.0.0.1',
      NUXT_SETUP_SECRET: SECRET,
      NUXT_CONTENT_DIR: join(workdir, 'content'),
      NUXT_USERS_DIR: join(workdir, 'users'),
      NUXT_ROLES_DIR: join(workdir, 'roles'),
      NUXT_QR_TOKENS_DIR: join(workdir, 'qr-tokens'),
      NODE_ENV: 'production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  server.stderr.on('data', d => process.stderr.write(`[srv] ${d}`))

  await waitReady()
  ok('сервер поднялся, /api/setup отвечает')

  // --- первичная настройка ---
  let r = client()
  let res = await r('GET', '/api/setup')
  assert.equal(res.status, 200)
  assert.equal(res.data.available, true)
  assert.equal(res.data.configured, true)
  ok('setup доступен и требует секрет')

  res = await r('POST', '/api/setup', {
    setupSecret: 'wrong', username: 'admin', pseudonym: 'Админ', password: 'admin-pass-1',
  })
  assert.equal(res.status, 403)
  ok('неверный секрет setup → 403')

  res = await r('POST', '/api/setup', {
    setupSecret: SECRET, username: 'admin', pseudonym: 'Админ', password: 'admin-pass-1',
  })
  assert.equal(res.status, 200)
  assert.equal(res.data.user.username, 'admin')
  ok('setup создаёт админа и сессию')

  res = await r('GET', '/api/auth/me')
  assert.equal(res.data.user.username, 'admin')
  ok('сессия работает (/api/auth/me)')

  // setup закрыт навсегда
  res = await r('GET', '/api/setup')
  assert.equal(res.data.available, false)
  ok('после создания админа setup закрыт')

  // --- пользователи ---
  res = await r('POST', '/api/users', { username: 'teacher1', pseudonym: 'Учитель', role: 'teacher', password: 'teacher-pass-1' })
  assert.equal(res.status, 200)
  res = await r('POST', '/api/users', { username: 'student1', pseudonym: 'Ученик', role: 'student', password: 'student-pass-1' })
  assert.equal(res.status, 200)
  ok('созданы учитель и ученик')

  // --- логин учителя ---
  const teacher = client()
  res = await teacher('POST', '/api/auth/login', { username: 'teacher1', password: 'teacher-pass-1' })
  assert.equal(res.status, 200)
  res = await teacher('POST', '/api/auth/login', { username: 'teacher1', password: 'bad-password' })
  // rate-limit не сработает на 1 попытке, но 401 должен быть
  assert.equal(res.status, 401)
  ok('логин учителя + отказ по неверному паролю')

  // --- курс ---
  res = await teacher('POST', '/api/courses', { title: 'Алгебра', slug: 'algebra' })
  assert.equal(res.status, 200)
  const courseSlug = res.data.course.slug
  assert.equal(courseSlug, 'algebra')
  ok('курс создан')

  res = await teacher('POST', `/api/courses/${courseSlug}/roster`, { username: 'student1', action: 'add' })
  assert.equal(res.status, 200)
  ok('ученик зачислен в курс')

  // --- тема (материал) ---
  res = await teacher('POST', `/api/courses/${courseSlug}/topics`, {
    title: 'Тема: уравнения', type: 'doc', content: '## Уравнения\n\nТекст темы.',
  })
  assert.equal(res.status, 200)
  const material = res.data.material
  assert.ok(material.slug)
  ok('тема создана')

  res = await teacher('GET', `/api/courses/${courseSlug}/topics/${material.slug}`)
  assert.equal(res.status, 200)
  assert.ok(res.data.material.html.includes('Уравнения'))
  ok('тема отдаётся с html')

  // --- задание: полный цикл ---
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments`, {
    title: 'ДЗ №1', type: 'general', description: '# Задание\n\nРешите уравнение.', due: '2026-12-01', maxPoints: 10,
  })
  assert.equal(res.status, 200)
  const assignment = res.data.assignment
  assert.equal(assignment.status, 'draft')
  ok('задание создано (draft)')

  // ученик не видит черновик
  let student = client()
  res = await student('POST', '/api/auth/login', { username: 'student1', password: 'student-pass-1' })
  assert.equal(res.status, 200)
  res = await student('GET', `/api/courses/${courseSlug}/assignments`)
  assert.equal(res.data.assignments.length, 0)
  ok('ученик не видит черновик')

  // выдача — тот самый путь, где был баг с модалкой
  res = await teacher('PATCH', `/api/courses/${courseSlug}/assignments/${assignment.id}`, {
    status: 'published', type: 'general', audience: [], groups: ['public'],
  })
  assert.equal(res.status, 200)
  assert.equal(res.data.assignment.status, 'published')
  ok('задание выдано (PATCH status=published)')

  res = await student('GET', `/api/courses/${courseSlug}/assignments`)
  assert.equal(res.data.assignments.length, 1)
  res = await student('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}`)
  assert.equal(res.status, 200)
  ok('ученик видит выданное задание по id')

  // сдача
  res = await student('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/submit`, {
    answer: '# Решение\n\nx = 5',
  })
  assert.equal(res.status, 200)
  assert.equal(res.data.submission.status, 'submitted')
  ok('ученик сдал задание')

  // оценка учителем
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/grade/student1`, {
    grade: 9, feedback: 'Отлично',
  })
  assert.equal(res.status, 200)
  assert.equal(res.data.submission.status, 'returned')
  assert.equal(res.data.submission.grade, 9)
  ok('учитель поставил оценку')

  res = await student('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}/submit`)
  assert.equal(res.data.submission.grade, 9)
  ok('ученик видит свою оценку')

  // --- квиз в теме ---
  res = await teacher('POST', `/api/courses/${courseSlug}/topics/${material.slug}/quizzes`, {
    title: 'Проверка', questions: [{
      id: 'q1', type: 'single', prompt: '2+2?', points: 1,
      options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }], correct: 'b',
    }],
  })
  assert.equal(res.status, 200)
  const quiz = res.data.quiz
  ok('квиз создан')

  res = await student('POST', `/api/courses/${courseSlug}/topics/${material.slug}/quizzes/${quiz.id}/attempts`, {
    answers: { q1: 'b' },
  })
  assert.equal(res.status, 200)
  assert.equal(res.data.attempt.score, 1)
  ok('ученик прошёл квиз, авто-оценка работает')

  // --- лента ---
  res = await teacher('POST', `/api/courses/${courseSlug}/stream`, { text: 'Первый пост' })
  assert.equal(res.status, 200)
  res = await student('GET', `/api/courses/${courseSlug}/stream`)
  assert.ok(Array.isArray(res.data) && res.data.length >= 1)
  ok('лента: пост виден ученику')

  // --- HTML-страницы (SSR smoke) ---
  for (const path of ['/', '/login', `/courses/${courseSlug}`, `/courses/${courseSlug}/topics/${material.slug}`, `/courses/${courseSlug}/assignments`, `/courses/${courseSlug}/assignments/${assignment.id}`]) {
    res = await teacher('GET', path)
    assert.equal(res.status, 200, `GET ${path} → ${res.status}`)
  }
  ok('SSR-страницы курса отдают 200')

  // --- журнал оценок ---
  res = await teacher('GET', `/api/courses/${courseSlug}/grades`)
  assert.equal(res.status, 200)
  assert.equal(res.data.assignments.length, 1)
  ok('журнал оценок содержит задание')

  // ================= адверсариальный / расширенный прогон =================

  // --- повторный setup запрещён ---
  res = await r('POST', '/api/setup', { setupSecret: SECRET, username: 'hacker', pseudonym: 'X', password: 'password1' })
  assert.ok([400, 401, 403, 409].includes(res.status), `повторный setup → ${res.status}`)
  ok('повторный setup → 403')

  // --- ученик не может в админку ---
  for (const [m, p, b] of [
    ['GET', '/api/users', undefined],
    ['POST', '/api/users', { username: 'hax0r', pseudonym: 'X', role: 'admin', password: 'password1' }],
    ['GET', '/api/roles', undefined],
    ['POST', '/api/roles', { name: 'super', title: 'S', scope: 'owner', permissions: ['*'] }],
    ['PATCH', '/api/users/teacher1', { pseudonym: 'X' }],
    ['POST', '/api/users/teacher1/password', { password: 'hacked-pass-1' }],
  ]) {
    res = await student(m, p, b)
    assert.ok([400, 401, 403].includes(res.status), `${m} ${p} учеником → ${res.status}`)
  }
  ok('ученик отрезан от users/roles admin API')

  // --- валидатор отсекает мусор ---
  res = await teacher('POST', '/api/users', { username: '../evil', pseudonym: 'X', role: 'student' })
  assert.equal(res.status, 400)
  res = await teacher('POST', '/api/courses', { title: 'ab' })
  assert.equal(res.status, 400)
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments`, { title: 'ok-title', description: 'x', due: 'не-дата' })
  assert.equal(res.status, 400)
  ok('zod-валидация отклоняет traversal/короткие/битые даты')

  // --- несуществующие сущности → 404/400, не 500 ---
  res = await teacher('GET', `/api/courses/no-such-course/topics/x`)
  assert.ok([400, 404].includes(res.status), `topics 404 → ${res.status}`)
  res = await teacher('GET', `/api/courses/${courseSlug}/topics/..%2F..%2Fusers`)
  assert.ok([400, 404].includes(res.status))
  res = await student('GET', `/api/courses/${courseSlug}/topics/nonexistent-topic`)
  assert.ok([400, 404].includes(res.status))
  ok('несуществующие/битые id → 4xx')

  // --- лимиты частоты: второй пост/комментарий сразу → 429 ---
  res = await teacher('POST', `/api/courses/${courseSlug}/stream`, { text: 'второй подряд' })
  assert.equal(res.status, 429)
  assert.ok((res.data?.data?.retryAfter ?? 0) > 0, 'retryAfter в ответе')
  ok('лимит ленты: второе сообщение подряд → 429')

  res = await teacher('GET', `/api/courses/${courseSlug}/stream`)
  const chatPostId = res.data[0].id
  res = await teacher('POST', `/api/courses/${courseSlug}/stream/${chatPostId}/comments`, { text: 'первый комментарий' })
  assert.equal(res.status, 200)
  res = await teacher('POST', `/api/courses/${courseSlug}/stream/${chatPostId}/comments`, { text: 'второй подряд' })
  assert.equal(res.status, 429)
  ok('лимит обсуждения: второй комментарий подряд → 429')

  // --- XSS в ленте: markdown рендерится, script вырезан ---
  res = await student('POST', `/api/courses/${courseSlug}/stream`, { text: '<script>alert(1)</script> **жирный**' })
  assert.equal(res.status, 200)
  assert.ok(!String(res.data.html).includes('<script'), 'script вырезан')
  assert.ok(String(res.data.html).includes('<strong>'), 'markdown отрендерен')
  ok('XSS в посте ленты вырезается')

  // --- вложения задания: права, traversal, размер, сессия ---
  const fdFile = (name, bytes = 4) => {
    const fd = new FormData()
    fd.append('file', new Blob([Buffer.alloc(bytes)]), name)
    return fd
  }
  res = await student('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('pic.png'))
  assert.equal(res.status, 403)
  ok('ученик не может приложить файл к заданию')

  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('../../etc/passwd'))
  assert.equal(res.status, 200)
  assert.equal(res.data.name, 'passwd')
  ok('traversal в имени вложения не уходит за каталог')

  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('big.bin', 10 * 1024 * 1024 + 1))
  assert.equal(res.status, 400)
  ok('файл больше 10 МБ → 400')

  const anonUpload = client()
  res = await anonUpload('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('x.png'))
  assert.equal(res.status, 401)
  ok('загрузка без сессии → 401')

  // --- вложение задания: URL в html описания и скачивание ---
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('pic-e2e.png'))
  assert.equal(res.status, 200)
  res = await teacher('PATCH', `/api/courses/${courseSlug}/assignments/${assignment.id}`, {
    description: 'Файл: ![pic](pic-e2e.png)',
  })
  assert.equal(res.status, 200)
  res = await teacher('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}`)
  assert.ok(
    String(res.data.assignment.html).includes(`/assignments/${assignment.id}/attachments/pic-e2e.png`),
    'html описания ссылается на вложения задания',
  )
  res = await teacher('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments/pic-e2e.png`)
  assert.equal(res.status, 200)
  ok('вложение задания: URL в html описания и скачивание')

  // --- CSRF: мутация с чужого origin отклоняется, безопасный GET и запросы без Origin проходят ---
  res = await teacher('PATCH', `/api/courses/${courseSlug}/assignments/${assignment.id}`, { title: 'ДЗ №1' }, { origin: 'http://evil.example' })
  assert.equal(res.status, 403)
  res = await teacher('GET', `/api/courses/${courseSlug}/stream`, undefined, { origin: 'http://evil.example' })
  assert.equal(res.status, 200)
  res = await teacher('PATCH', `/api/courses/${courseSlug}/assignments/${assignment.id}`, { title: 'ДЗ №1' })
  assert.equal(res.status, 200)
  ok('CSRF: чужой Origin → 403, GET и запросы без Origin проходят')

  // --- битый multipart: нет поля file ---
  const fdNoFile = new FormData()
  fdNoFile.append('other', 'x')
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdNoFile)
  assert.equal(res.status, 400)
  ok('multipart без поля file → 400')

  // --- гонка загрузок с одним именем: не должно быть двойного успеха ---
  const [up1, up2] = await Promise.all([
    teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('race.png')),
    teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/attachments`, fdFile('race.png')),
  ])
  assert.deepEqual([up1.status, up2.status].sort((a, b) => a - b), [200, 409])
  ok('одно имя файла грузится один раз (200 + 409)')

  // --- гонка: два одновременных поста проходят только один ---
  res = await r('POST', '/api/users', { username: 'racer', pseudonym: 'Гонщик', role: 'student', password: 'racer-pass-1' })
  assert.equal(res.status, 200)
  res = await teacher('POST', `/api/courses/${courseSlug}/roster`, { username: 'racer', action: 'add' })
  assert.equal(res.status, 200)
  const racer = client()
  res = await racer('POST', '/api/auth/login', { username: 'racer', password: 'racer-pass-1' })
  assert.equal(res.status, 200)
  const race = await Promise.all([
    racer('POST', `/api/courses/${courseSlug}/stream`, { text: 'гонка 1' }),
    racer('POST', `/api/courses/${courseSlug}/stream`, { text: 'гонка 2' }),
  ])
  assert.deepEqual(race.map(x => x.status).sort((a, b) => a - b), [200, 429])
  ok('гонка: два одновременных поста → один 200, один 429')

  // --- гигантский JSON отклоняется валидацией, а не роняет сервер ---
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments`, {
    title: 'huge', description: 'x'.repeat(300_000),
  })
  assert.equal(res.status, 400)
  ok('гигантское описание → 400')

  // --- QR-вход ---
  res = await teacher('POST', '/api/users/student1/qr', { ttl: 'class' })
  assert.equal(res.status, 200)
  assert.ok(res.data.token, 'qr endpoint вернул токен')
  // анонимный вход по QR
  const anon = client()
  const qrToken = res.data.token
  res = await anon('POST', '/api/auth/qr', { token: qrToken })
  assert.equal(res.status, 200)
  res = await anon('GET', '/api/auth/me')
  assert.equal(res.data.user.username, 'student1')
  ok('QR-токен выдаётся и логинит')
  // повторное использование того же QR → отказ (one-time)
  const anon2 = client()
  res = await anon2('POST', '/api/auth/qr', { token: qrToken })
  assert.ok(res.status === 400 || res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410, `повторный QR → ${res.status}`)
  ok('QR-токен одноразовый')

  // --- logout ---
  const tmp = client()
  res = await tmp('POST', '/api/auth/login', { username: 'student1', password: 'student-pass-1' })
  assert.equal(res.status, 200)
  res = await tmp('GET', '/api/auth/me')
  assert.equal(res.data.user.username, 'student1')
  res = await tmp('POST', '/api/auth/logout')
  assert.equal(res.status, 200)
  res = await tmp('GET', '/api/auth/me')
  assert.equal(res.data.user, null, 'после logout сессия мертва')
  // и защищённый эндпоинт требует авторизацию
  res = await tmp('GET', '/api/users')
  assert.equal(res.status, 401)
  ok('logout завершает сессию')

  // --- users admin: список, patch, сброс пароля ---
  res = await r('GET', '/api/users')
  assert.ok(res.data.users.length >= 3, 'users list')
  res = await r('PATCH', '/api/users/student1', { pseudonym: 'Ученик-2' })
  assert.equal(res.status, 200)
  assert.equal(res.data.user.pseudonym, 'Ученик-2')
  res = await r('POST', '/api/users/student1/password', {})
  assert.equal(res.status, 200)
  assert.ok(res.data.generatedPassword, 'reset password вернул новый пароль')
  const newPass = res.data.generatedPassword
  const relogin = client()
  res = await relogin('POST', '/api/auth/login', { username: 'student1', password: newPass })
  assert.equal(res.status, 200)
  // сброс пароля гасит все сессии student1 — перелогиниваем основную сессию
  student = client()
  res = await student('POST', '/api/auth/login', { username: 'student1', password: newPass })
  assert.equal(res.status, 200)
  ok('admin: список/переименование/сброс пароля')

  // --- roles CRUD ---
  res = await r('GET', '/api/roles')
  assert.ok(Array.isArray(res.data.roles ?? res.data) && (res.data.roles ?? res.data).length >= 1)
  res = await r('POST', '/api/roles', { name: 'helper', title: 'Помощник', scope: 'member', permissions: ['materials.view'] })
  assert.equal(res.status, 200, JSON.stringify(res.data))
  const roleName = res.data.role?.name ?? res.data.name ?? 'helper'
  res = await r('PATCH', `/api/roles/${roleName}`, { title: 'Помощник-2', scope: 'member', permissions: ['materials.view'] })
  assert.equal(res.status, 200, JSON.stringify(res.data))
  res = await r('DELETE', `/api/roles/${roleName}`)
  assert.equal(res.status, 200)
  ok('roles: CRUD работает')

  // --- группы ---
  res = await teacher('POST', `/api/courses/${courseSlug}/groups`, { title: 'Группа А', members: ['student1'] })
  assert.equal(res.status, 200)
  const group = res.data.group ?? res.data
  res = await teacher('GET', `/api/courses/${courseSlug}/groups`)
  assert.ok((res.data.groups ?? res.data).length >= 1)
  res = await teacher('PATCH', `/api/courses/${courseSlug}/groups/${group.id}`, { title: 'Группа Б' })
  assert.equal(res.status, 200)
  res = await student('POST', `/api/courses/${courseSlug}/groups`, { title: 'Взлом', members: [] })
  assert.ok([401, 403].includes(res.status))
  res = await teacher('DELETE', `/api/courses/${courseSlug}/groups/${group.id}`)
  assert.equal(res.status, 200)
  ok('группы: CRUD + запрет ученику')

  // --- вложения материала (multipart) ---
  const fd = new FormData()
  fd.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt')
  res = await teacher('POST', `/api/courses/${courseSlug}/topics/${material.slug}/attachments`, fd)
  assert.equal(res.status, 200, JSON.stringify(res.data))
  const attName = res.data.name
  res = await student('GET', `/api/courses/${courseSlug}/topics/${material.slug}/attachments/${encodeURIComponent(attName)}`)
  assert.equal(res.status, 200)
  const badFd = new FormData()
  badFd.append('file', new Blob(['x'], { type: 'text/html' }), 'evil.html')
  res = await teacher('POST', `/api/courses/${courseSlug}/topics/${material.slug}/attachments`, badFd)
  assert.equal(res.status, 400, 'html-вложение отклонено')
  res = await student('POST', `/api/courses/${courseSlug}/topics/${material.slug}/attachments`, fd)
  assert.ok([401, 403].includes(res.status))
  ok('вложения: upload/download, .html запрещён, ученик не пишет')

  // --- comments/resubmit на сдаче ---
  res = await student('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}/submit`)
  assert.equal(res.status, 200)
  res = await teacher('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/submissions/student1/comments`, { text: 'Хорошо' })
  assert.equal(res.status, 200)
  res = await student('GET', `/api/courses/${courseSlug}/assignments/${assignment.id}/submissions/student1/comments`)
  assert.equal(res.status, 200)
  const comments = Array.isArray(res.data) ? res.data : res.data.comments
  assert.ok(comments?.length >= 1, 'комментарий учителя виден ученику')
  // ученик может комментировать СВОЮ сдачу
  res = await student('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/submissions/student1/comments`, { text: 'уточнение' })
  assert.equal(res.status, 200)
  // но не чужую/несуществующую
  res = await student('POST', `/api/courses/${courseSlug}/assignments/${assignment.id}/submissions/student2/comments`, { text: 'сам себе' })
  assert.ok([401, 403, 404].includes(res.status), `коммент чужой сдачи → ${res.status}`)
  ok('комментарии к сдаче: teacher пишет, student читает, чужое — нельзя')

  // --- stream comments ---
  const feed = await student('GET', `/api/courses/${courseSlug}/stream`)
  const postId = feed.data[0]?.id
  assert.ok(postId)
  res = await student('POST', `/api/courses/${courseSlug}/stream/${postId}/comments`, { text: 'коммент' })
  assert.equal(res.status, 200)
  ok('комментарий к посту ленты')

  // --- grades export + link-title SSRF + material-types ---
  res = await teacher('GET', `/api/grades/export?course=${courseSlug}`)
  assert.equal(res.status, 200, `export → ${res.status}`)
  // приватные/loopback адреса отклоняются до соединения
  for (const bad of ['http://127.0.0.1/', 'http://localhost/', 'http://169.254.169.254/latest/meta-data', 'http://10.0.0.1/', 'http://[::1]/']) {
    res = await teacher('GET', `/api/link-title?url=${encodeURIComponent(bad)}`)
    assert.ok([400, 403].includes(res.status), `link-title ${bad} → ${res.status}`)
  }
  // не-http схемы
  res = await teacher('GET', `/api/link-title?url=${encodeURIComponent('file:///etc/passwd')}`)
  assert.equal(res.status, 400)
  ok('link-title: SSRF — внутренние адреса и схемы отклонены')
  res = await teacher('GET', '/api/material-types')
  assert.equal(res.status, 200)
  // публичный URL может не резолвиться в тестовом окружении — принимаем 200/400/502, но не 500
  res = await teacher('GET', '/api/link-title?url=https://example.com')
  assert.ok([200, 400, 502].includes(res.status), `link-title public → ${res.status}`)
  ok('grades export / material-types / link-title отвечают')

  // --- XSS через API: title с html ---
  res = await teacher('POST', `/api/courses/${courseSlug}/topics`, {
    title: 'XSS <script>alert(1)</script>', type: 'doc', content: '[x](javascript:alert(1))',
  })
  assert.equal(res.status, 200)
  const xssMat = res.data.material
  res = await student('GET', `/api/courses/${courseSlug}/topics/${xssMat.slug}`)
  assert.ok(!/<script/i.test(res.data.material.html), 'html без script')
  assert.ok(!/href="javascript:/i.test(res.data.material.html))
  ok('XSS в title/content нейтрализуется')

  console.log(`\nE2E: ${passed} проверок пройдено`)
}

main()
  .catch((e) => {
    console.error('\nE2E FAILED:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    if (server) {
      server.kill('SIGTERM')
      await new Promise(r => server.once('exit', r))
    }
    if (workdir) {
      // git-журнал может дозаписывать при shutdown — retry
      for (let i = 0; i < 5; i++) {
        try {
          await rm(workdir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 })
          break
        } catch { await new Promise(r => setTimeout(r, 300)) }
      }
    }
    setTimeout(() => process.exit(process.exitCode ?? 0), 300)
  })
