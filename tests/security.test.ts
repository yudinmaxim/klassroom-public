import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { renderDocMarkdown } from '../server/lib/md'
import {
  usernameSchema, courseSlugSchema, materialSlugSchema,
  externalLinkSchema, commentBodySchema, createMaterialBodySchema,
  quizBodySchema, gradeSubmissionBodySchema,
} from '../server/lib/validation'
import { createFilesContentStore } from '../server/adapters/files-content-store'
import { builtinDefaultsFor } from '../server/lib/permissions'
import type { ContentStore } from '../server/ports/content-store'
import type { UserPublic } from '#shared/types'

/**
 * Адверсариальные тесты: XSS в markdown/полях, path traversal во вложениях
 * и параметрах, YAML-инъекции в заголовках, обходы валидации.
 * Цель — сломать приложение там, где теоретически может быть дыра.
 */

const roleStore = {
  async listRoles() { return [] },
  async getRole(name: string) { return builtinDefaultsFor(name) },
  async saveRole() { throw new Error('not implemented') },
  async deleteRole() { /* noop */ },
}
const journal = { record() { /* noop */ } }

const SLUG = 'test-course'

function actor(username: string, role: string): UserPublic {
  return { username, pseudonym: username, role: role as UserPublic['role'], createdAt: '' }
}
const teacher = actor('teacher', 'teacher')
const s1 = actor('s1', 'student')
const s3 = actor('s3', 'student') // не в курсе

let dir = ''
let store: ContentStore

const CTX = { courseSlug: SLUG, materialSlug: 'mat', attachments: [] as string[] }

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'klassroom-sec-'))
  store = createFilesContentStore(dir, journal as never, roleStore as never)
  await store.createCourse(teacher, { title: 'Алгебра', slug: SLUG })
  await store.addStudent(teacher, SLUG, s1.username)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

// ---------- XSS в markdown ----------

test('xss: raw HTML и script-теги вырезаются', () => {
  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)>',
    '<iframe src="https://evil.com"></iframe>',
    '<object data="x.swf"></object>',
    '<embed src="x.swf">',
    '<form action="https://evil.com"><input></form>',
    '<a href="javascript:alert(1)">click</a>',
    '<style>body{display:none}</style>',
    '<<script>alert(1)</script>',
    '"<script>alert(1)</script>"',
  ]
  for (const p of payloads) {
    const { html } = renderDocMarkdown(p, CTX)
    // опасны только ЖИВЫЕ теги/атрибуты; экранированный текст (&lt;script&gt;) безопасен
    assert.ok(!/<(script|iframe|object|embed|form|style|svg)\b/i.test(html), `тег: ${p} → ${html}`)
    assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(html), `обработчик: ${p} → ${html}`)
  }
})

test('xss: javascript:/data:/vbscript: ссылки не проходят', () => {
  const payloads = [
    '[клик](javascript:alert(1))',
    '[клик](JaVaScRiPt:alert(1))',
    '[клик](javascript&#58;alert(1))',
    '[клик](data:text/html,<script>alert(1)</script>)',
    '[клик](vbscript:msgbox(1))',
    '[клик](file:///etc/passwd)',
    '![img](javascript:alert(1))',
    '![img](data:image/svg+xml,<svg onload=alert(1)>)',
    '![img](data:text/html;base64,PHNjcmlwdD4=)',
    '[клик](//evil.com/xss)',
  ]
  for (const p of payloads) {
    const { html } = renderDocMarkdown(p, CTX)
    // markdown-it/sanitize не должны выдать кликабельную ссылку с опасной схемой
    assert.ok(!/href\s*=\s*["']?\s*(javascript|data|vbscript|file):/i.test(html), `схема: ${p} → ${html}`)
    assert.ok(!/href\s*=\s*["']?\s*\/\//i.test(html), `protocol-relative: ${p} → ${html}`)
    assert.ok(!/<img\b/i.test(html), `img: ${p} → ${html}`)
  }
})

test('xss: вложения — path traversal и не-известные имена не переписываются', () => {
  const ctx = { ...CTX, attachments: ['ok.txt'] }
  const payloads = [
    '[x](../../etc/passwd)',
    '[x](../../../etc/passwd)',
    '[x](..%2F..%2Fsecret.txt)',
    '[x](%2e%2e%2fsecret.txt)',
    '[x](....//....//secret.txt)',
    '[x](a\\..\\..\\secret.txt)',
    '[x](ok.txt/../../etc/passwd)',
  ]
  for (const p of payloads) {
    const { html } = renderDocMarkdown(p, ctx)
    // ничего не должно превратиться в API-выдачу вложений с traversal
    assert.ok(!/attachments\/(\.\.|%2e|etc\/passwd)/i.test(html), `утечка: ${p} → ${html}`)
  }
  // известное вложение переписывается корректно
  const ok = renderDocMarkdown('[x](ok.txt)', ctx)
  assert.ok(ok.html.includes('/api/courses/test-course/topics/mat/attachments/ok.txt'))
})

test('xss: вики-ссылки и трекинг внешних ссылок не инъектируют', () => {
  const ctx = { ...CTX, trackEntity: 'topic:abc', attachments: [] }
  // [[...]] принимает только [a-z0-9-] — пробуем сломать
  for (const p of ['[[<script>]]', '[[a" onmouseover="x]]', '[[../etc]]', '[[a](javascript:x)]]']) {
    const { html } = renderDocMarkdown(p, ctx)
    assert.ok(!/<script|<a [^>]*onmouseover|href="javascript:/i.test(html), `утечка: ${p} → ${html}`)
  }
  // трекинг: javascript:-ссылка не должна попасть в go-редирект
  const tracked = renderDocMarkdown('[x](javascript:alert(1)) [y](https://ok.com)', ctx)
  assert.ok(!/go\?to=[^"']*javascript/i.test(tracked.html), tracked.html)
  assert.ok(tracked.html.includes('go?to='), 'https-ссылка должна трекаться')
})

test('xss: заголовки и таблицы — инъекция id/style/class', () => {
  const { html } = renderDocMarkdown(
    '# <script>alert(1)</script>\n\n| a | b |\n|---|---|\n| <img src=x onerror=alert(1)> | `x` |',
    CTX,
  )
  assert.ok(!/<script|<img\b/i.test(html), html)
  // id у заголовков генерируется slugger'ом — только [a-z0-9-]
  const { html: h2 } = renderDocMarkdown('## Заголовок "onmouseover"=x', CTX)
  const id = h2.match(/<h2 id="([^"]*)"/)?.[1]
  assert.ok(id && /^[a-z0-9-]+$/.test(id), `плохой id: ${id} в ${h2}`)
})

// ---------- Валидация схем ----------

test('validation: username/courseSlug/materialSlug отсекают traversal и мусор', () => {
  const badUsernames = ['../etc', 'a/b', 'a\\b', 'user name', 'юзер', 'ab', 'a'.repeat(33), 'user<script>']
  for (const u of badUsernames) {
    assert.equal(usernameSchema.safeParse(u).success, false, `username принят: ${u}`)
  }
  const goodUsernames = ['student-1', 'teacher', 'a1b2c3']
  for (const u of goodUsernames) assert.equal(usernameSchema.safeParse(u).success, true, u)

  const badCourses = ['..', '../x', 'a/b', 'Курс', 'x'.repeat(65), '-start', 'a b', 'a_b']
  for (const c of badCourses) {
    assert.equal(courseSlugSchema.safeParse(c).success, false, `courseSlug принят: ${c}`)
  }

  const badIds = ['../etc', 'a/b', 'a b', '%2e%2e', 'a'.repeat(81), '..', 'a;b', 'a$b']
  for (const i of badIds) {
    assert.equal(materialSlugSchema.safeParse(i).success, false, `materialSlug принят: ${i}`)
  }
})

test('validation: externalLinkSchema — только http(s)', () => {
  const bad = ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://x.com', 'vbscript:x', '']
  for (const u of bad) assert.equal(externalLinkSchema.safeParse({ title: 't', url: u }).success, false, u)
  assert.equal(externalLinkSchema.safeParse({ title: 't', url: 'https://ok.com' }).success, true)
  assert.equal(externalLinkSchema.safeParse({ title: 't', url: 'http://ok.com/path?q=1' }).success, true)
})

test('validation: длины и типы — переполнение отклоняется', () => {
  assert.equal(commentBodySchema.safeParse({ text: 'x'.repeat(8001) }).success, false)
  assert.equal(commentBodySchema.safeParse({ text: '   ' }).success, false)
  assert.equal(gradeSubmissionBodySchema.safeParse({ grade: 1001 }).success, false)
  assert.equal(gradeSubmissionBodySchema.safeParse({ grade: -1 }).success, false)
  assert.equal(createMaterialBodySchema.safeParse({ title: 'ab' }).success, false)
  assert.equal(createMaterialBodySchema.safeParse({ title: 'ok-title', content: 'x'.repeat(200_001) }).success, false)
  // квиз: пустые вопросы, дубли id, слишком много вопросов
  assert.equal(quizBodySchema.safeParse({ title: 'q', questions: [] }).success, false)
  // новые поля свободного ответа: границы и типы
  assert.equal(quizBodySchema.safeParse({
    title: 'q',
    questions: [{ id: 'q1', type: 'text', prompt: 'p', points: 1, accepted: ['x'.repeat(2001)] }],
  }).success, false)
  assert.equal(quizBodySchema.safeParse({
    title: 'q',
    questions: [{
      id: 'q1', type: 'text', prompt: 'p', points: 1,
      accepted: Array.from({ length: 21 }, (_, i) => `a${i}`),
    }],
  }).success, false)
  assert.equal(quizBodySchema.safeParse({
    title: 'q',
    questions: [{ id: 'q1', type: 'text', prompt: 'p', points: 1, accepted: ['ok'], revealOnWrong: 'yes' }],
  }).success, false)
  assert.equal(quizBodySchema.safeParse({
    title: 'q',
    questions: [{ id: 'q1', type: 'text', prompt: 'p', points: 1, accepted: ['ok'], revealOnWrong: true }],
  }).success, true)
  assert.equal(quizBodySchema.safeParse({
    title: 'q',
    questions: [{ id: 'q1', type: 'single', prompt: 'p', points: 1, options: [{ id: 'a', text: 'A' }], correct: 'missing' }],
  }).success, true) // correct может ссылаться на несуществующий option — проверка на уровне store?
})

// ---------- Вложения: traversal и запрещённые типы ----------

test('attachments: traversal-имена и опасные расширения', async () => {
  const m = await store.createMaterial(teacher, SLUG, { title: 'Файлы', type: 'doc', content: '' })
  const data = Buffer.from('x')

  // path traversal НЕ должен приводить к записи вне attachments/:
  // адаптер берёт basename — проверяем, что возвращённое имя чистое
  const traversal = ['../../etc/passwd', '..\\..\\win.ini', 'a/b/c.txt', 'ok.txt/../../etc/passwd']
  for (const name of traversal) {
    const n = await store.addAttachment(teacher, SLUG, m.slug, { name, data })
    assert.ok(!/[\\/]|\.\./.test(n), `traversal не зачищен: ${name} → ${n}`)
    assert.ok(n.length > 0 && n.length <= 64)
    await store.removeAttachment(teacher, SLUG, m.slug, n)
  }

  // опасные/невалидные имена отклоняются
  const bad = [
    '.hidden', 'file.svg', 'file.html', 'file.htm', 'file.xhtml', 'file.js', 'file.mjs',
    'file.exe', 'file.bat', 'file.cmd', 'file.svg.exe', 'file.txt.exe',
    'x'.repeat(65) + '.txt', '', 'name?.txt', 'name#.txt', 'name%.txt',
    '<script>.txt', 'a"b.txt',
  ]
  for (const name of bad) {
    await assert.rejects(
      store.addAttachment(teacher, SLUG, m.slug, { name, data }),
      undefined,
      `имя принято: ${name}`,
    )
  }
  // безопасные имена проходят (включая unicode и вложенные точки)
  const ok = ['doc final v2.pdf', 'Отчёт (1).docx', 'файл.2024.txt', 'a+b-c_d.e.txt']
  for (const name of ok) {
    const n = await store.addAttachment(teacher, SLUG, m.slug, { name, data })
    await store.removeAttachment(teacher, SLUG, m.slug, n)
  }
})

test('attachments: чужой материал и ученик — доступ запрещён', async () => {
  const m = await store.createMaterial(teacher, SLUG, { title: 'Приват', type: 'doc', content: '' })
  await store.addAttachment(teacher, SLUG, m.slug, { name: 'secret.txt', data: Buffer.from('s3cr3t') })

  // ученик не может добавлять/удалять вложения материалов
  await assert.rejects(store.addAttachment(s1, SLUG, m.slug, { name: 'evil.txt', data: Buffer.from('x') }))
  await assert.rejects(store.removeAttachment(s1, SLUG, m.slug, 'secret.txt'))

  // ученик из курса МОЖЕТ читать вложение материала (если материал виден)
  const got = await store.getAttachment(s1, SLUG, m.slug, 'secret.txt')
  assert.ok(got, 'ученик курса должен читать вложения видимого материала')

  // посторонний (не в курсе) — не читает
  await assert.rejects(store.getAttachment(s3, SLUG, m.slug, 'secret.txt'))
})

test('attachments: submission — только своя сдача, traversal в имени', async () => {
  const a = await store.createAssignment(teacher, SLUG, { title: 'ДЗ', type: 'general' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ответ')

  // s3 не в курсе и не сдавал — не может ни читать, ни писать вложения сдачи
  await assert.rejects(store.addSubmissionAttachment(s3, SLUG, a.id, 's1', { name: 'x.txt', data: Buffer.from('x') }))
  const leak = await store.getSubmissionAttachment(s3, SLUG, a.id, 's1', 'x.txt').catch(() => null)
  assert.equal(leak, null, 'посторонний не должен читать чужую сдачу')

  // traversal-имя в get — либо reject, либо null, но не утечка
  const trav = await store.getSubmissionAttachment(s1, SLUG, a.id, 's1', '../../users/s1.yml').catch(() => null)
  assert.equal(trav, null)
})

test('attachments: assignment — права, traversal, опасные расширения', async () => {
  const a = await store.createAssignment(teacher, SLUG, { title: 'ДЗ с файлом', type: 'general' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  const data = Buffer.from('file-data')
  await store.addAssignmentAttachment(teacher, SLUG, a.id, { name: 'pic.png', data })

  // ученик курса читает, но не меняет
  const got = await store.getAssignmentAttachment(s1, SLUG, a.id, 'pic.png')
  assert.deepEqual(got?.data, data)
  await assert.rejects(store.addAssignmentAttachment(s1, SLUG, a.id, { name: 'x.png', data }))
  await assert.rejects(store.removeAssignmentAttachment(s1, SLUG, a.id, 'pic.png'))

  // посторонний не читает
  await assert.rejects(store.getAssignmentAttachment(s3, SLUG, a.id, 'pic.png'))

  // запрещённое расширение
  await assert.rejects(store.addAssignmentAttachment(teacher, SLUG, a.id, { name: 'evil.svg', data }))
  // traversal не пишет вне каталога вложений
  assert.equal(
    await store.addAssignmentAttachment(teacher, SLUG, a.id, { name: '../../etc/passwd', data }),
    'passwd',
  )
  const leak = await store.getAssignmentAttachment(teacher, SLUG, a.id, '../../users/x.yml').catch(() => null)
  assert.equal(leak, null)
})

// ---------- XSS через API-уровень store (title/content сохраняются, рендер чист) ----------

test('xss: вредоносный контент материала хранится, но рендер безопасен', async () => {
  const evil = '<script>alert(document.cookie)</script>\n\n[click](javascript:alert(1))\n\n![x](data:text/html;base64,PHNjcmlwdD4=)'
  const m = await store.createMaterial(teacher, SLUG, { title: 'Тест <script>x</script>', type: 'doc', content: evil })
  const got = await store.getMaterial(s1, SLUG, m.slug)
  assert.ok(got)
  assert.ok(!/<(script|img|iframe|svg)\b/i.test(got.html), got.html)
  assert.ok(!/href\s*=\s*["']?\s*(javascript|data):/i.test(got.html), got.html)
  // title хранится сырым (Vue экранирует при выводе) — проверяем только что не падает
  assert.ok(got.title.length > 0)
})

test('xss: title с YAML-метасимволами не ломает файлы', async () => {
  const evilTitle = 'Название\n---\nmalicious: true\n  key: value\nend'
  const m = await store.createMaterial(teacher, SLUG, { title: 'ok-title', type: 'doc', content: '' })
  await store.updateMaterial(teacher, SLUG, m.slug, { title: evilTitle })
  // slug следует за названием — читаем по иммутабельному id
  const got = await store.getMaterial(teacher, SLUG, m.id)
  assert.equal(got?.title, evilTitle)
  // и повторное чтение по id работает — YAML не сломан
  const again = await store.getMaterial(teacher, SLUG, m.id)
  assert.equal(again?.title, evilTitle)
})

// ---------- Гонки и edge-cases ----------

test('race: параллельные создания материалов не конфликтуют по id', async () => {
  const results = await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      store.createMaterial(teacher, SLUG, { title: `Материал ${i}`, type: 'doc', content: '' })),
  )
  const ids = new Set(results.map(m => m.id))
  assert.equal(ids.size, 5, 'id должны быть уникальны')
})

test('edge: пустые/спецсимвольные ответы и оценки', async () => {
  const a = await store.createAssignment(teacher, SLUG, { title: 'ДЗ', type: 'general' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ok')
  // grade: null = сброс, 0 = валидно, >maxPoints отклоняется схемой
  const g1 = await store.gradeSubmission(teacher, SLUG, a.id, 's1', { grade: 0, feedback: '' })
  assert.equal(g1.grade, 0)
  const g2 = await store.gradeSubmission(teacher, SLUG, a.id, 's1', { grade: null, feedback: '' })
  assert.equal(g2.grade, null)
})
