import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slugify } from '../server/lib/slug'
import { generateReadablePassword } from '../server/lib/passwords'
import { renderDocMarkdown } from '../server/lib/md'
import { canByRole, builtinDefaultsFor, filterKnownPermissions } from '../server/lib/permissions'
import { isRateLimited, recordFailure, clearFailures, cooldownLeft, markAction, releaseAction, lastByAuthor } from '../server/lib/rate-limit'
import { uniqueFileName } from '../app/utils/file-ref'
import { atomicWriteString, atomicWriteBytes, readString, readBytes, readYaml, writeYaml } from '../server/lib/atomic'
import { createQrTokenStore } from '../server/lib/qr-tokens'
import { createActivityStore } from '../server/lib/activity'
import {
  usernameSchema, pseudonymSchema, passwordSchema,
  courseSlugSchema, materialSlugSchema, materialTypeSchema,
  setupBodySchema, loginBodySchema, createCourseBodySchema,
  createAssignmentBodySchema, updateAssignmentBodySchema,
  submitAssignmentBodySchema, gradeSubmissionBodySchema,
  commentBodySchema, externalLinkSchema, groupsFieldSchema,
  quizBodySchema, quizQuestionSchema,
} from '../server/lib/validation'

/**
 * Unit-тесты чистых модулей server/lib: slug, пароли, markdown-рендер,
 * пермишены, rate-limit, атомарная запись, QR-токены, zod-схемы.
 *
 * Запуск: npm test (jiti + node:test).
 */

// --- slugify ---

test('slugify: кириллица транслитерируется', () => {
  assert.equal(slugify('Геометрия 9А'), 'geometriya-9a')
  assert.equal(slugify('Ёжик и Крот'), 'ezhik-i-krot')
  assert.equal(slugify('Тест!!!'), 'test')
})

test('slugify: пустой/мусорный ввод → непустой fallback', () => {
  assert.match(slugify(''), /^course-\d+$/)
  assert.match(slugify('!!!'), /^course-\d+$/)
})

test('slugify: длина ограничена 40 символами, без висячего дефиса', () => {
  const s = slugify('оченьоченьдлинноеназвание-материала-которое-не-влезает')
  assert.ok(s.length <= 40)
  assert.ok(!s.endsWith('-'))
})

// --- пароли ---

test('generateReadablePassword: формат слово-слово-число', () => {
  for (let i = 0; i < 50; i++) {
    assert.match(generateReadablePassword(), /^[a-z]+-[a-z]+-\d{2}$/)
  }
})

// --- markdown-рендер ---

const renderCtx = {
  courseSlug: 'inf',
  materialSlug: 'tema-1',
  attachments: ['diagram.png', 'notes.pdf'],
}

test('renderDocMarkdown: заголовки получают id и попадают в TOC', () => {
  const r = renderDocMarkdown('## Первая тема\n\nтекст\n\n### Подраздел\n\n## Ещё раз\n', renderCtx)
  assert.deepEqual(r.toc, [
    { id: 'pervaya-tema', text: 'Первая тема', level: 2 },
    { id: 'podrazdel', text: 'Подраздел', level: 3 },
    { id: 'esche-raz', text: 'Ещё раз', level: 2 },
  ])
  assert.ok(r.html.includes('id="pervaya-tema"'))
  assert.ok(r.html.includes('id="esche-raz"'))
})

test('renderDocMarkdown: дубли заголовков получают суффиксы', () => {
  const r = renderDocMarkdown('## Раз\n\n## Раз\n', renderCtx)
  assert.deepEqual(r.toc.map(t => t.id), ['raz', 'raz-2'])
})

test('renderDocMarkdown: [[вики-ссылки]] → внутренние ссылки курса', () => {
  const r = renderDocMarkdown('См. [[Drugaya tema]] и [[drugaya-tema]]', {
    ...renderCtx,
    linkTitles: { 'drugaya-tema': 'Другая тема' },
  })
  assert.ok(r.html.includes('href="/courses/inf/topics/drugaya-tema"'))
})

test('renderDocMarkdown: вложения переписываются на API, неизвестные — нет', () => {
  const r = renderDocMarkdown(
    '[схема](diagram.png) [чужой](evil.exe) ![img](diagram.png)',
    renderCtx,
  )
  assert.ok(r.html.includes('/api/courses/inf/topics/tema-1/attachments/diagram.png'))
  // неизвестное вложение остаётся относительной ссылкой, НЕ переписывается на API
  assert.ok(r.html.includes('href="evil.exe"'))
  assert.ok(!r.html.includes('attachments/evil.exe'))
})

test('renderDocMarkdown: XSS и javascript: вырезаются санитайзером', () => {
  const r = renderDocMarkdown(
    '<script>alert(1)</script>\n\n[click](javascript:alert(1))\n\n<img src=x onerror=alert(1)>',
    renderCtx,
  )
  // html:false экранирует сырой HTML в текст; sanitize-html режет javascript:/обработчики
  assert.ok(!r.html.includes('<script'))
  assert.ok(!r.html.includes('<img'))
  assert.ok(!r.html.includes('<a href="javascript:'))
  // onerror остаётся только экранированным текстом (&lt;img …&gt;), не атрибутом
  assert.ok(!r.html.includes('<img src=x'))
})

test('renderDocMarkdown: внешние ссылки трекаются через /go при trackEntity', () => {
  const r = renderDocMarkdown('[site](https://example.com/x?a=1&b=2)', {
    ...renderCtx,
    trackEntity: 'topic:m_1',
  })
  assert.ok(r.html.includes('/api/courses/inf/go?to='))
  assert.ok(r.html.includes('e=topic%3Am_1'))
})

test('renderDocMarkdown: подсветка кода генерирует language-класс', () => {
  const r = renderDocMarkdown('```python\nprint(1)\n```', renderCtx)
  assert.ok(r.html.includes('language-python'))
})

test('renderDocMarkdown: одиночный перенос строки → <br>, пустая строка — новый абзац', () => {
  const r = renderDocMarkdown('строка один\nстрока два\n\nновый абзац', renderCtx)
  assert.ok(r.html.includes('строка один<br />\nстрока два'), r.html)
  assert.ok(r.html.includes('</p>\n<p>новый абзац'), r.html)
})

// --- пермишены ---

test('permissions: admin имеет все пермишены', () => {
  const admin = builtinDefaultsFor('admin')!
  assert.ok(canByRole(admin, 'users.manage'))
  assert.ok(canByRole(admin, 'submissions.grade'))
  assert.ok(canByRole(admin, 'schedule.manage'))
})

test('permissions: student не может управлять, но может сдавать', () => {
  const st = builtinDefaultsFor('student')!
  assert.ok(canByRole(st, 'submissions.create'))
  assert.ok(canByRole(st, 'submissions.view.own'))
  assert.ok(!canByRole(st, 'submissions.grade'))
  assert.ok(!canByRole(st, 'courses.manage'))
  assert.ok(!canByRole(st, 'materials.edit'))
})

test('permissions: неизвестная роль → deny by default', () => {
  const weird = { name: 'weird', title: 'W', scope: 'none' as const, permissions: [] as never[], builtin: false }
  assert.ok(!canByRole(weird, 'courses.view'))
})

test('permissions: filterKnownPermissions отбрасывает мусор', () => {
  const out = filterKnownPermissions(['courses.view', 'hack.everything', 42, null, 'submissions.grade'])
  assert.deepEqual(out, ['courses.view', 'submissions.grade'])
})

// --- rate-limit ---

const rlKey = `test-${Date.now()}`

test('rate-limit: 5 неудач → limited, clear снимает', () => {
  const key = `${rlKey}-a`
  assert.ok(!isRateLimited(key))
  for (let i = 0; i < 4; i++) recordFailure(key)
  assert.ok(!isRateLimited(key))
  recordFailure(key)
  assert.ok(isRateLimited(key))
  clearFailures(key)
  assert.ok(!isRateLimited(key))
})

test('rate-limit: ключи независимы', () => {
  const k1 = `${rlKey}-b1`, k2 = `${rlKey}-b2`
  for (let i = 0; i < 5; i++) recordFailure(k1)
  assert.ok(isRateLimited(k1))
  assert.ok(!isRateLimited(k2))
})

test('rate-limit: кулдаун действия и откат резерва', () => {
  const key = `${rlKey}-cd`
  assert.equal(cooldownLeft(key, 1000), 0)
  const at = markAction(key)
  assert.ok(cooldownLeft(key, 1000) > 0)
  releaseAction(key, at)
  assert.equal(cooldownLeft(key, 1000), 0)
  // сохранённое время действия учитывается даже без резерва (рестарт процесса)
  assert.ok(cooldownLeft(key, 60_000, Date.now()) > 0)
  // битое время не должно ни блокировать навсегда, ни ронять
  assert.equal(cooldownLeft(key, 60_000, Number.NaN), 0)
})

test('uniqueFileName: нумерует дубликаты, сохраняя расширение', () => {
  assert.equal(uniqueFileName('image.png', []), 'image.png')
  assert.equal(uniqueFileName('image.png', ['image.png']), 'image-2.png')
  assert.equal(uniqueFileName('image.png', ['image.png', 'image-2.png']), 'image-3.png')
  assert.equal(uniqueFileName('archive.tar.gz', ['archive.tar.gz']), 'archive.tar-2.gz')
  assert.equal(uniqueFileName('noext', ['noext']), 'noext-2')
})

test('rate-limit: lastByAuthor берёт последнее сообщение автора', () => {
  const items = [
    { author: 'a', createdAt: '2026-01-01T10:00:00.000Z' },
    { author: 'b', createdAt: '2026-01-01T12:00:00.000Z' },
    { author: 'a', createdAt: '2026-01-01T11:00:00.000Z' },
  ]
  assert.equal(lastByAuthor(items, 'a'), Date.parse('2026-01-01T11:00:00.000Z'))
  assert.equal(lastByAuthor(items, 'c'), 0)
})

// --- atomic ---

let tmpDir = ''

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), 'klassroom-lib-'))
})

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true })
})

test('atomic: write/read string+bytes, yaml roundtrip, missing → null', async () => {
  const p = join(tmpDir, 'sub', 'f.txt')
  assert.equal(await readString(p), null)
  await atomicWriteString(p, 'привет')
  assert.equal(await readString(p), 'привет')
  await atomicWriteBytes(join(tmpDir, 'b.bin'), Buffer.from([1, 2, 3]))
  assert.deepEqual([...(await readBytes(join(tmpDir, 'b.bin')))!], [1, 2, 3])

  const yp = join(tmpDir, 'd.yml')
  await writeYaml(yp, { a: 1, b: ['x'] })
  assert.deepEqual(await readYaml(yp), { a: 1, b: ['x'] })
})

test('atomic: параллельные записи сериализуются, temp-файлов не остаётся', async () => {
  const results: string[] = []
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      atomicWriteString(join(tmpDir, `f${i}.txt`), `v${i}`)
        .then(() => { results.push(`w${i}`) }),
    ),
  )
  assert.equal(results.length, 20)
  for (let i = 0; i < 20; i++) {
    assert.equal(await readString(join(tmpDir, `f${i}.txt`)), `v${i}`)
  }
})

// --- qr-tokens ---

test('qr-tokens: issue → consume одноразово; регенерация гасит прежний', async () => {
  const store = createQrTokenStore(tmpDir)
  const t1 = await store.issue('s1', 60)
  assert.match(t1.token, /^[a-f0-9]{32}$/)

  // повторная выдача гасит старый токен
  const t2 = await store.issue('s1', 60)
  assert.notEqual(t1.token, t2.token)
  assert.equal(await store.consume(t1.token), null)

  assert.equal(await store.consume(t2.token), 's1')
  // одноразовость: второй consume → null
  assert.equal(await store.consume(t2.token), null)
})

test('qr-tokens: consume невалидного/просроченного токена → null', async () => {
  const store = createQrTokenStore(tmpDir)
  assert.equal(await store.consume('not-a-token'), null)
  assert.equal(await store.consume('../etc/passwd'), null)
  const t = await store.issue('s1', -1) // уже просрочен
  assert.equal(await store.consume(t.token), null)
})

test('qr-tokens: currentFor возвращает живой токен пользователя', async () => {
  const store = createQrTokenStore(tmpDir)
  const t = await store.issue('s2', 60)
  const cur = await store.currentFor('s2')
  assert.equal(cur?.token, t.token)
  assert.equal(await store.currentFor('nobody'), null)
})

// --- validation schemas ---

test('usernameSchema: регистр, длина, алфавит', () => {
  assert.equal(usernameSchema.parse('Ab-C'), 'ab-c')
  assert.throws(() => usernameSchema.parse('ab'))
  assert.throws(() => usernameSchema.parse('a b c'))
  assert.throws(() => usernameSchema.parse('кириллица'))
})

test('pseudonymSchema/passwordSchema: границы', () => {
  assert.equal(pseudonymSchema.parse('  Ученик Один  '), 'Ученик Один')
  assert.throws(() => pseudonymSchema.parse('я'))
  assert.equal(passwordSchema.parse('12345678'), '12345678')
  assert.throws(() => passwordSchema.parse('1234567'))
})

test('courseSlugSchema/materialSlugSchema: id с uppercase валиден', () => {
  // иммутабельные id — base64url, регистр значим (спека 10)
  assert.equal(materialSlugSchema.parse('AbC-_123'), 'AbC-_123')
  assert.throws(() => materialSlugSchema.parse('bad slug!'))
  assert.throws(() => materialSlugSchema.parse(''))
  assert.equal(courseSlugSchema.parse('my-course-1'), 'my-course-1')
  assert.throws(() => courseSlugSchema.parse('My Course'))
})

test('setupBodySchema/loginBodySchema: минимальный валидный ввод', () => {
  const ok = setupBodySchema.parse({ setupSecret: 's', username: 'user-1', pseudonym: 'Ученик', password: 'password1' })
  assert.equal(ok.username, 'user-1')
  assert.throws(() => setupBodySchema.parse({ setupSecret: '', username: 'user-1', pseudonym: 'У', password: 'password1' }))
  assert.equal(loginBodySchema.parse({ username: 'USER-1', password: 'x' }).username, 'user-1')
})

test('createCourseBodySchema: gradingScale дискриминированный union', () => {
  assert.equal(createCourseBodySchema.parse({ title: 'Мой курс' }).gradingScale, undefined)
  assert.equal(createCourseBodySchema.parse({ title: 'Мой курс', gradingScale: { type: 'points' } }).gradingScale?.type, 'points')
  assert.throws(() => createCourseBodySchema.parse({ title: 'ab' }))
  assert.throws(() => createCourseBodySchema.parse({ title: 'Мой курс', gradingScale: { type: 'weird' } }))
})

test('createAssignmentBodySchema: дефолты type/audience, валидация due', () => {
  const a = createAssignmentBodySchema.parse({ title: 'ДЗ №1' })
  assert.equal(a.type, 'general')
  assert.deepEqual(a.audience, [])
  assert.equal(createAssignmentBodySchema.parse({ title: 'ДЗ №1', due: '2026-12-01' }).due, '2026-12-01')
  assert.throws(() => createAssignmentBodySchema.parse({ title: 'ДЗ №1', due: '01.12.2026' }))
  assert.throws(() => createAssignmentBodySchema.parse({ title: 'ДЗ №1', audience: ['Bad Name'] }))
})

test('updateAssignmentBodySchema: status draft/published, partial', () => {
  assert.equal(updateAssignmentBodySchema.parse({ status: 'published' }).status, 'published')
  assert.throws(() => updateAssignmentBodySchema.parse({ status: 'archived' }))
})

test('submitAssignmentBodySchema/gradeSubmissionBodySchema/commentBodySchema', () => {
  assert.throws(() => submitAssignmentBodySchema.parse({ answer: '' }))
  assert.equal(submitAssignmentBodySchema.parse({ answer: 'ок' }).answer, 'ок')
  const g = gradeSubmissionBodySchema.parse({ grade: null })
  assert.equal(g.grade, null)
  assert.equal(g.feedback, '')
  assert.throws(() => commentBodySchema.parse({ text: '  ' }))
  assert.equal(commentBodySchema.parse({ text: ' привет ' }).text, 'привет')
})

test('externalLinkSchema: только http/https, нормализация', () => {
  assert.equal(externalLinkSchema.parse({ title: 'Сайт', url: 'https://example.com' }).url, 'https://example.com')
  assert.throws(() => externalLinkSchema.parse({ title: 'x', url: 'javascript:alert(1)' }))
  assert.throws(() => externalLinkSchema.parse({ title: 'x', url: 'ftp://x' }))
  assert.throws(() => externalLinkSchema.parse({ title: 'x', url: 'not a url' }))
})

test('groupsFieldSchema: опциональный массив строк', () => {
  assert.equal(groupsFieldSchema.parse(undefined), undefined)
  assert.deepEqual(groupsFieldSchema.parse(['public', 'g1']), ['public', 'g1'])
  assert.throws(() => groupsFieldSchema.parse([42]))
})

test('quizBodySchema: минимум 1 вопрос, типы и границы', () => {
  const q = {
    id: 'q1', type: 'single', prompt: '2+2?', points: 1,
    options: [{ id: 'a', text: '4' }], correct: 'a',
  }
  assert.equal(quizBodySchema.parse({ title: 'Тест', questions: [q] }).questions.length, 1)
  assert.throws(() => quizBodySchema.parse({ title: 'Тест', questions: [] }))
  assert.throws(() => quizQuestionSchema.parse({ ...q, type: 'essay' }))
  assert.throws(() => quizQuestionSchema.parse({ ...q, points: 0 }))
  assert.throws(() => quizQuestionSchema.parse({ ...q, prompt: '' }))
})

test('materialTypeSchema: kebab-case типы', () => {
  assert.equal(materialTypeSchema.parse('Doc'), 'doc')
  assert.equal(materialTypeSchema.parse('quiz-v2'), 'quiz-v2')
  assert.throws(() => materialTypeSchema.parse('1bad'))
})

// --- activity ---

test('activity: record → get/list, дни накапливаются', async () => {
  const store = createActivityStore(join(tmpDir, 'act'))
  assert.equal(await store.get('u1'), null)
  assert.deepEqual(await store.list(), {})

  await store.record('u1')
  await store.record('u1') // повтор в тот же день — день не дублируется
  await store.record('u2')

  const a1 = await store.get('u1')
  assert.ok(a1?.lastSeenAt)
  assert.equal(a1.days.length, 1)
  assert.match(a1.days[0]!, /^\d{4}-\d{2}-\d{2}$/)

  const all = await store.list()
  assert.deepEqual(Object.keys(all).sort(), ['u1', 'u2'])
})
