#!/usr/bin/env node
/**
 * E2E-лаунчер для browser-тестов: поднимает собранное приложение
 * (.output/server/index.mjs) на временных данных, сидит минимальный
 * сценарий через API (admin → teacher → student → course → topic → draft assignment)
 * и ждёт. Используется как webServer в playwright.config.ts.
 *
 * Перед запуском нужен `npm run build`.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.E2E_PORT || 4899)
const BASE = `http://127.0.0.1:${PORT}`
const SECRET = 'e2e-setup-secret'

export const SEED = {
  admin: { username: 'admin', password: 'admin-pass-1' },
  teacher: { username: 'teacher1', password: 'teacher-pass-1' },
  student: { username: 'student1', password: 'student-pass-1' },
  courseSlug: 'algebra',
  materialSlug: 'tema-uravneniya',
}

async function api(method, path, body, cookie) {
  const headers = {}
  if (cookie) headers.cookie = cookie
  if (body !== undefined) headers['content-type'] = 'application/json'
  const res = await fetch(`${BASE}${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  })
  const setCookie = res.headers.get('set-cookie')
  const jar = setCookie ? setCookie.split(';')[0] : cookie
  let data = null
  try { data = await res.json() } catch { /* empty */ }
  return { status: res.status, data, cookie: jar }
}

async function waitReady(timeoutMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/setup`)
      if (res.status === 200) return
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 300))
  }
  throw new Error('server not ready')
}

async function seed() {
  // setup → admin
  let r = await api('POST', '/api/setup', {
    setupSecret: SECRET, username: SEED.admin.username,
    pseudonym: 'Админ', password: SEED.admin.password,
  })
  if (r.status !== 200) throw new Error(`setup failed: ${r.status} ${JSON.stringify(r.data)}`)
  const adminCookie = r.cookie

  // users
  for (const u of [SEED.teacher, SEED.student]) {
    r = await api('POST', '/api/users', {
      username: u.username, pseudonym: u.username, role: u.username === 'teacher1' ? 'teacher' : 'student',
      password: u.password,
    }, adminCookie)
    if (r.status !== 200) throw new Error(`create user ${u.username}: ${r.status}`)
  }

  // teacher login
  r = await api('POST', '/api/auth/login', { username: SEED.teacher.username, password: SEED.teacher.password })
  if (r.status !== 200) throw new Error('teacher login failed')
  const teacherCookie = r.cookie

  // course + roster + topic + draft assignment
  r = await api('POST', '/api/courses', { title: 'Алгебра', slug: SEED.courseSlug }, teacherCookie)
  if (r.status !== 200) throw new Error(`course: ${r.status} ${JSON.stringify(r.data)}`)

  r = await api('POST', `/api/courses/${SEED.courseSlug}/roster`, { username: SEED.student.username, action: 'add' }, teacherCookie)
  if (r.status !== 200) throw new Error(`roster: ${r.status}`)

  r = await api('POST', `/api/courses/${SEED.courseSlug}/topics`, {
    title: 'Тема: уравнения', type: 'doc', content: '## Уравнения\n\nТекст.',
  }, teacherCookie)
  if (r.status !== 200) throw new Error(`topic: ${r.status}`)
  SEED.materialSlug = r.data.material.slug

  r = await api('POST', `/api/courses/${SEED.courseSlug}/assignments`, {
    title: 'ДЗ №1', type: 'general', description: '# Задание\n\nРешите.', due: '2026-12-01', maxPoints: 10,
  }, teacherCookie)
  if (r.status !== 200) throw new Error(`assignment: ${r.status}`)
  SEED.assignmentId = r.data.assignment.id
}

const workdir = await mkdtemp(join(tmpdir(), 'klassroom-e2e-ui-'))
for (const d of ['content', 'users', 'roles', 'qr-tokens']) {
  await mkdir(join(workdir, d), { recursive: true })
}

// сидим ДО старта сервера? Нет — API нужен поднятый сервер.
// Поэтому: spawn → waitReady → seed → signal ready.
const server = spawn(process.execPath, [join(root, '.output/server/index.mjs')], {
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

try {
  await waitReady()
  await seed()
  // сид-данные для спеков (assignmentId генерируется — читаем из файла)
  await writeFile(join(root, 'tests/.e2e-seed.json'), JSON.stringify({ ...SEED, baseURL: BASE }, null, 2))
  console.log(`[e2e-server] ready on ${BASE}, seed:`, JSON.stringify(SEED))
  // держим процесс живым — playwright убьёт по завершении прогона
  process.on('SIGTERM', () => { server.kill('SIGTERM'); process.exit(0) })
  process.on('SIGINT', () => { server.kill('SIGTERM'); process.exit(0) })
  setInterval(() => {}, 60_000)
} catch (e) {
  console.error('[e2e-server] failed:', e)
  server.kill('SIGTERM')
  process.exit(1)
}
