import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createFilesContentStore } from '../server/adapters/files-content-store'
import { builtinDefaultsFor } from '../server/lib/permissions'
import type { ContentStore } from '../server/ports/content-store'
import type { UserPublic } from '#shared/types'

/**
 * Интеграционные тесты files-content-store: курсы, материалы и вложения,
 * полный цикл задания (draft → publish → submit → grade → resubmit →
 * комментарии → история версий), лента, журнал оценок, трекинг ссылок.
 *
 * Групповая видимость покрыта в groups.test.ts, квизы — в quizzes.test.ts.
 * Запуск: npm test (jiti + node:test).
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
const admin = actor('admin', 'admin')
const outsider = actor('outsider', 'teacher') // учитель чужого курса
const s1 = actor('s1', 'student')
const s2 = actor('s2', 'student')
const s3 = actor('s3', 'student') // не в курсе

let dir = ''
let store: ContentStore

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'klassroom-store-'))
  store = createFilesContentStore(dir, journal as never, roleStore as never)
  await store.createCourse(teacher, { title: 'Алгебра', slug: SLUG })
  await store.addStudent(teacher, SLUG, s1.username)
  await store.addStudent(teacher, SLUG, s2.username)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

// ---------- курсы ----------

test('courses: CRUD + видимость по ролям', async () => {
  const list = await store.listCourses(teacher)
  assert.equal(list.length, 1)
  assert.equal(list[0]!.slug, SLUG)

  // ученик видит только зачисленные курсы
  assert.equal((await store.listCourses(s1)).length, 1)
  assert.equal((await store.listCourses(s3)).length, 0)
  assert.equal(await store.getCourse(s3, SLUG), null)

  // настройки курса — только владелец/admin
  await assert.rejects(store.updateCourse(outsider, SLUG, { title: 'Чужой' }))
  const upd = await store.updateCourse(admin, SLUG, { title: 'Алгебра-2' })
  assert.equal(upd.title, 'Алгебра-2')

  await store.deleteCourse(teacher, SLUG)
  assert.equal(await store.getCourse(teacher, SLUG), null)
})

test('courses: ученик не может создавать курсы и управлять roster', async () => {
  await assert.rejects(store.createCourse(s1, { title: 'Мой курс' }))
  await assert.rejects(store.addStudent(s1, SLUG, 'x-1'))
  await assert.rejects(store.removeStudent(outsider, SLUG, 's1'))
})

// ---------- материалы ----------

test('materials: CRUD, html+toc, переименование по id и slug', async () => {
  const m = await store.createMaterial(teacher, SLUG, {
    title: 'Тема про функции', type: 'doc', content: '## Раздел\n\nтекст [[tema-pro-funkcii]]',
  })
  assert.ok(m.id)
  assert.equal(m.slug, 'tema-pro-funkcii')

  const got = await store.getMaterial(teacher, SLUG, m.id)
  assert.equal(got?.title, 'Тема про функции')
  assert.ok(got?.html.includes('<h2'))
  assert.ok(got?.toc.length === 1)

  // доступ по slug (legacy) и по id — оба работают
  assert.ok(await store.getMaterial(teacher, SLUG, m.slug))

  // ученик читает, но не редактирует
  assert.ok(await store.getMaterial(s1, SLUG, m.id))
  await assert.rejects(store.updateMaterial(s1, SLUG, m.id, { title: 'Взлом' }))

  const upd = await store.updateMaterial(teacher, SLUG, m.id, { title: 'Новая тема' })
  assert.equal(upd.slug, 'novaya-tema')
  // вики-ссылка в своём же тексте переписана со старого slug
  const payload = upd.payload as { content: string }
  assert.ok(!payload.content.includes('[[тема-про-функции]]'))
  assert.ok(payload.content.includes('[[novaya-tema]]'))

  await store.deleteMaterial(teacher, SLUG, m.id)
  await assert.rejects(store.getMaterial(teacher, SLUG, m.id), /не найден/i)
})

test('materials: вложения — add/get/remove с проверкой прав', async () => {
  const m = await store.createMaterial(teacher, SLUG, { title: 'С файлами', type: 'doc', content: '' })
  const data = Buffer.from('binary-content')

  const name = await store.addAttachment(teacher, SLUG, m.slug, { name: 'pic.png', data })
  assert.equal(name, 'pic.png')
  // дубликат имени → 409
  await assert.rejects(store.addAttachment(teacher, SLUG, m.slug, { name: 'pic.png', data }))

  // ученик может скачать, но не может добавить/удалить
  const got = await store.getAttachment(s1, SLUG, m.slug, 'pic.png')
  assert.equal(got?.mime, 'image/png')
  assert.deepEqual(got?.data, data)
  await assert.rejects(store.addAttachment(s1, SLUG, m.slug, { name: 'x.png', data }))
  await assert.rejects(store.removeAttachment(s1, SLUG, m.slug, 'pic.png'))

  await store.removeAttachment(teacher, SLUG, m.slug, 'pic.png')
  assert.equal(await store.getAttachment(teacher, SLUG, m.slug, 'pic.png'), null)
})

// ---------- задания: жизненный цикл ----------

async function makeAssignment(input: Parameters<ContentStore['createAssignment']>[2] = { title: 'ДЗ №1', type: 'general' }) {
  return store.createAssignment(teacher, SLUG, { type: 'general', ...input })
}

test('assignments: draft невидим ученику; publish делает видимым', async () => {
  const a = await makeAssignment()
  // черновик: ученик не видит ни в списке, ни напрямую (404)
  assert.equal((await store.listAssignments(s1, SLUG)).length, 0)
  await assert.rejects(store.getAssignment(s1, SLUG, a.id), /не найден/i)
  assert.equal((await store.listAssignments(teacher, SLUG)).length, 1)

  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  const mine = await store.listAssignments(s1, SLUG)
  assert.equal(mine.length, 1)
  assert.equal(mine[0]!.myStatus, 'none')
  assert.ok(await store.getAssignment(s1, SLUG, a.slug)) // и по slug
})

test('assignments: частное задание видит только audience', async () => {
  const a = await makeAssignment({ title: 'Личное ДЗ', type: 'private', audience: ['s1'] })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })

  assert.equal((await store.listAssignments(s1, SLUG)).length, 1)
  assert.equal((await store.listAssignments(s2, SLUG)).length, 0)
  await assert.rejects(store.getAssignment(s2, SLUG, a.id), /не найден/i)
  // не-участник курса тоже не видит
  await assert.rejects(store.getAssignment(s3, SLUG, a.id), /не найден|Курс/i)
  // audience не утекает ученику в summary
  const list = await store.listAssignments(s1, SLUG)
  assert.equal(list[0]!.audience, undefined)
})

test('assignments: валидация частного задания и аудитории', async () => {
  // private без audience → 400
  await assert.rejects(makeAssignment({ title: 'Приват', type: 'private' }))
  // audience не из roster → 400
  await assert.rejects(makeAssignment({ title: 'Приват', type: 'private', audience: ['s3', 'ghost'] }))
  // инвариант при update: перевод в private без audience → 400
  const a = await makeAssignment()
  await assert.rejects(store.updateAssignment(teacher, SLUG, a.id, { type: 'private' }))
})

// ---------- сдачи ----------

test('submissions: submit → grade → returned; видимость и права', async () => {
  const a = await makeAssignment({ title: 'ДЗ', maxPoints: 10 })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })

  const sub = await store.submitAssignment(s1, SLUG, a.id, '# Мой ответ\n\nРешение.')
  assert.equal(sub.status, 'submitted')
  assert.equal(sub.grade, null)

  // ученик видит свою сдачу, статус в списке обновился
  const own = await store.getOwnSubmission(s1, SLUG, a.id)
  assert.equal(own?.status, 'submitted')
  assert.ok(own?.html.includes('<h1'))
  const list = await store.listAssignments(s1, SLUG)
  assert.equal(list[0]!.myStatus, 'submitted')

  // чужую сдачу ученик не видит; список сдач — только учителю
  assert.equal(await store.getOwnSubmission(s2, SLUG, a.id), null)
  await assert.rejects(store.listSubmissions(s1, SLUG, a.id))
  const subs = await store.listSubmissions(teacher, SLUG, a.id)
  assert.equal(subs.length, 1)
  assert.equal(subs[0]!.username, 's1')

  // оценка → returned
  const graded = await store.gradeSubmission(teacher, SLUG, a.id, 's1', { grade: 9, feedback: 'Хорошо' })
  assert.equal(graded.status, 'returned')
  assert.equal(graded.grade, 9)
  assert.equal(graded.feedback, 'Хорошо')

  const list2 = await store.listAssignments(s1, SLUG)
  assert.equal(list2[0]!.myStatus, 'returned')
  assert.equal(list2[0]!.myGrade, 9)

  // детали сдачи + пустая история (пересдач не было)
  const detail = await store.getSubmissionDetail(teacher, SLUG, a.id, 's1')
  assert.equal(detail.submission.grade, 9)
  assert.equal(detail.history.length, 0)
})

test('submissions: draft/невыданное задание сдавать нельзя', async () => {
  const a = await makeAssignment()
  await assert.rejects(store.submitAssignment(s1, SLUG, a.id, 'ответ'), /не найден/i)
  // после unpublish тоже нельзя
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'draft' })
  await assert.rejects(store.submitAssignment(s1, SLUG, a.id, 'ответ'), /не найден/i)
})

test('submissions: пересдача → история версий, оценка сбрасывается', async () => {
  const a = await makeAssignment({ title: 'ДЗ', allowResubmit: true })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })

  await store.submitAssignment(s1, SLUG, a.id, 'версия 1')
  await store.gradeSubmission(teacher, SLUG, a.id, 's1', { grade: 5, feedback: 'плохо' })
  const second = await store.submitAssignment(s1, SLUG, a.id, 'версия 2')
  assert.equal(second.grade, null) // оценка относилась к v1

  const detail = await store.getSubmissionDetail(teacher, SLUG, a.id, 's1')
  assert.equal(detail.history.length, 1)
  assert.equal(detail.history[0]!.answer, 'версия 1')
  assert.equal(detail.history[0]!.grade, 5)
  assert.ok(detail.history[0]!.html.includes('версия 1'))
})

test('submissions: allowResubmit=false и override', async () => {
  const a = await makeAssignment({ title: 'ДЗ', allowResubmit: false })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })

  await store.submitAssignment(s1, SLUG, a.id, 'ответ')
  await assert.rejects(store.submitAssignment(s1, SLUG, a.id, 'ещё'), /Пересдача/)
  // s2 ещё не сдавал — может сдать первый раз
  await store.submitAssignment(s2, SLUG, a.id, 'ответ s2')

  // override разрешает конкретному ученику
  await store.setResubmitOverride(teacher, SLUG, a.id, 's1', true)
  await store.submitAssignment(s1, SLUG, a.id, 'пересдача')
  // override=false запрещает даже при allowResubmit=true
  const b = await makeAssignment({ title: 'ДЗ2', allowResubmit: true })
  await store.updateAssignment(teacher, SLUG, b.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, b.id, 'ответ')
  await store.setResubmitOverride(teacher, SLUG, b.id, 's1', false)
  await assert.rejects(store.submitAssignment(s1, SLUG, b.id, 'ещё'), /Пересдача/)
  // override для не-участника курса → 400
  await assert.rejects(store.setResubmitOverride(teacher, SLUG, b.id, 's3', true))
})

test('submissions: комментарии — ученик↔учитель, markdown→html', async () => {
  const a = await makeAssignment({ title: 'ДЗ' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ответ')

  const c1 = await store.addSubmissionComment(teacher, SLUG, a.id, 's1', 'Глянь **сюда**')
  assert.ok(c1.html.includes('<strong>'))
  const c2 = await store.addSubmissionComment(s1, SLUG, a.id, 's1', 'Спасибо!')

  const teacherView = await store.listSubmissionComments(teacher, SLUG, a.id, 's1')
  assert.equal(teacherView.length, 2)
  const studentView = await store.listSubmissionComments(s1, SLUG, a.id, 's1')
  assert.equal(studentView.length, 2)
  // чужой тред недоступен (404 — не сливаем факт существования сдачи)
  await assert.rejects(store.listSubmissionComments(s2, SLUG, a.id, 's1'))
  await assert.rejects(store.addSubmissionComment(s2, SLUG, a.id, 's1', 'влом'))
  // комментарий к несуществующей сдаче → 404
  await assert.rejects(store.addSubmissionComment(teacher, SLUG, a.id, 's2', 'нет сдачи'))
  void c2
})

test('submissions: вложения сдачи — владелец vs проверяющий', async () => {
  const a = await makeAssignment({ title: 'ДЗ' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ответ')

  // чужой файл прикладывать нельзя
  await assert.rejects(
    store.addSubmissionAttachment(s2, SLUG, a.id, 's1', { name: 'x.txt', data: Buffer.from('x') }),
    /своей сдаче/,
  )
  const name = await store.addSubmissionAttachment(s1, SLUG, a.id, 's1', { name: 'rabota.pdf', data: Buffer.from('PDF') })
  assert.equal(name, 'rabota.pdf')

  // проверяющий и ученик-владелец видят файл; посторонний — нет
  const byTeacher = await store.getSubmissionAttachment(teacher, SLUG, a.id, 's1', 'rabota.pdf')
  assert.equal(byTeacher?.mime, 'application/pdf')
  const byOwner = await store.getSubmissionAttachment(s1, SLUG, a.id, 's1', 'rabota.pdf')
  assert.ok(byOwner)
  await assert.rejects(store.getSubmissionAttachment(s2, SLUG, a.id, 's1', 'rabota.pdf'))

  // удалять может владелец или проверяющий
  await store.removeSubmissionAttachment(teacher, SLUG, a.id, 's1', 'rabota.pdf')
  assert.equal(await store.getSubmissionAttachment(teacher, SLUG, a.id, 's1', 'rabota.pdf'), null)
})

test('assignments: удаление каскадно сносит сдачи и комментарии', async () => {
  const a = await makeAssignment({ title: 'ДЗ' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ответ')
  await store.addSubmissionComment(teacher, SLUG, a.id, 's1', 'коммент')

  await store.deleteAssignment(teacher, SLUG, a.id)
  await assert.rejects(store.getAssignment(teacher, SLUG, a.id), /не найден/i)
  await assert.rejects(store.getOwnSubmission(s1, SLUG, a.id), /не найден/i)
  await assert.rejects(store.listSubmissions(teacher, SLUG, a.id), /не найден/i)
  // ученик не может удалить
  const b = await makeAssignment({ title: 'ДЗ2' })
  await assert.rejects(store.deleteAssignment(s1, SLUG, b.id))
  // чужой учитель не может
  await assert.rejects(store.deleteAssignment(outsider, SLUG, b.id))
})

test('assignments: вложения — add/get/remove с проверкой прав', async () => {
  const a = await makeAssignment({ title: 'Задание с файлом' })
  const data = Buffer.from('assignment-binary')

  const name = await store.addAssignmentAttachment(teacher, SLUG, a.id, { name: 'pic.png', data })
  assert.equal(name, 'pic.png')
  // дубликат имени → 409
  await assert.rejects(store.addAssignmentAttachment(teacher, SLUG, a.id, { name: 'pic.png', data }))

  // ученик видит вложение только после выдачи; скачать может, менять — нет
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  const got = await store.getAssignmentAttachment(s1, SLUG, a.id, 'pic.png')
  assert.equal(got?.mime, 'image/png')
  assert.deepEqual(got?.data, data)
  assert.deepEqual((await store.getAssignment(teacher, SLUG, a.id))?.attachments, ['pic.png'])
  // картинка в описании резолвится в URL вложения при рендере
  await store.updateAssignment(teacher, SLUG, a.id, { description: 'Смотрите ![pic](pic.png)' })
  assert.ok(
    (await store.getAssignment(teacher, SLUG, a.id))?.html
      .includes(`/api/courses/${SLUG}/assignments/${a.id}/attachments/pic.png`),
    'картинка должна ссылаться на вложения задания, а не темы',
  )
  await assert.rejects(store.addAssignmentAttachment(s1, SLUG, a.id, { name: 'x.png', data }))
  await assert.rejects(store.removeAssignmentAttachment(s1, SLUG, a.id, 'pic.png'))

  await store.removeAssignmentAttachment(teacher, SLUG, a.id, 'pic.png')
  assert.equal(await store.getAssignmentAttachment(teacher, SLUG, a.id, 'pic.png'), null)
  // убираем за собой: тесты дальше считают выданные задания
  await store.deleteAssignment(teacher, SLUG, a.id)
})

// ---------- лента ----------

test('stream: посты и комментарии, права и видимость', async () => {
  const p = await store.addStreamPost(teacher, SLUG, 'Объявление: **домашка**')
  assert.ok(p.html.includes('<strong>'))

  // время последнего своего поста — для лимита частоты
  assert.equal(await store.lastStreamPostAt(teacher, SLUG), p.createdAt)
  assert.equal(await store.lastStreamPostAt(s1, SLUG), null)
  await assert.rejects(store.lastStreamPostAt(s3, SLUG))

  const posts = await store.listStreamPosts(s1, SLUG)
  assert.equal(posts.length, 1)
  assert.equal(posts[0]!.lastCommentAt, null)

  const c = await store.addStreamComment(s1, SLUG, p.id, 'Понял, спасибо')
  assert.equal(c.author, 's1')

  const withComments = await store.listStreamComments(teacher, SLUG, p.id)
  assert.equal(withComments.length, 1)
  // lastCommentAt обновился в посте
  const again = await store.listStreamPosts(teacher, SLUG)
  assert.ok(again[0]!.lastCommentAt)

  // посторонний не участник → 404/403
  await assert.rejects(store.listStreamPosts(s3, SLUG))
  await assert.rejects(store.addStreamPost(s3, SLUG, 'спам'))
})

test('stream feed: глобальная лента собирает посты доступных курсов', async () => {
  await store.addStreamPost(teacher, SLUG, 'пост в курсе')
  const feed = await store.listStreamFeed(s1)
  assert.equal(feed.length, 1)
  assert.equal(feed[0]!.course, SLUG)
  // у s3 курсов нет → пусто
  assert.equal((await store.listStreamFeed(s3)).length, 0)
})

// ---------- журнал оценок ----------

test('gradebook: матрица ученик × задание, ученику — только своя строка', async () => {
  const a = await makeAssignment({ title: 'ДЗ', maxPoints: 10 })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })
  await store.submitAssignment(s1, SLUG, a.id, 'ответ')
  await store.gradeSubmission(teacher, SLUG, a.id, 's1', { grade: 8, feedback: '' })
  // черновик не попадает в журнал
  await makeAssignment({ title: 'Черновик' })

  const book = await store.getGradebook(teacher, SLUG)
  assert.equal(book.assignments.length, 1)
  assert.equal(book.rows.length, 2) // s1 + s2 (s2 не сдавал — строка есть)
  const row1 = book.rows.find(r => r.student === 's1')!
  const cell = row1.cells.find(c => c.assignmentSlug === a.slug)
  assert.ok(cell)
  assert.equal(cell.grade, 8)

  const own = await store.getGradebook(s1, SLUG)
  assert.equal(own.canSeeAll, false)
  assert.equal(own.rows.length, 1)
  assert.equal(own.rows[0]!.student, 's1')
})

// ---------- трекинг ссылок ----------

test('link stats: запись клика и статистика только для проверяющих', async () => {
  const a = await makeAssignment({ title: 'ДЗ' })
  await store.updateAssignment(teacher, SLUG, a.id, { status: 'published' })

  const entity = `assign:${a.id}`
  await store.recordLinkClick(s1, SLUG, entity, 'https://example.com/x')
  await store.recordLinkClick(s1, SLUG, entity, 'https://example.com/x') // антиспам: 2-й за минуту не считается
  await store.recordLinkClick(s1, SLUG, entity, 'https://example.com/y')

  const stats = await store.getLinkStats(teacher, SLUG, entity)
  assert.equal(stats.length, 2)
  const x = stats.find(s => s.url === 'https://example.com/x')!
  assert.equal(x.users[0]!.count, 1) // вторая запись в минуту отсечена

  // ученик статистику не видит; несуществующая сущность — молча не пишется
  await assert.rejects(store.getLinkStats(s1, SLUG, entity))
  // несуществующая сущность — запись молча пропускается, статистика → 403
  await store.recordLinkClick(s1, SLUG, 'assign:nonexistent', 'https://x')
  await assert.rejects(store.getLinkStats(teacher, SLUG, 'assign:nonexistent'))
})

// ---------- покрытие курса: обложка и прочее ----------

test('course cover: установка/отдача/удаление с проверкой типа', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]) // сигнатура PNG
  await assert.rejects(
    store.setCourseCover(teacher, SLUG, { name: 'evil.svg', data: Buffer.from('<svg/>') }),
    /Обложка|только|формат/i,
  )
  const name = await store.setCourseCover(teacher, SLUG, { name: 'cover.png', data: png })
  assert.ok(name)

  const got = await store.getCourseCover(s1, SLUG)
  assert.equal(got?.mime, 'image/png')
  assert.deepEqual(got?.data, png)

  await store.removeCourseCover(teacher, SLUG)
  assert.equal(await store.getCourseCover(teacher, SLUG), null)
})

// ---------- журнал посещаемости ----------

test('attendance: CRUD + отметки + права', async () => {
  // создание — учитель курса
  const e = await store.createAttendance(teacher, SLUG, {
    date: '2026-11-20', title: 'Первая пара', comment: 'тема: дроби',
  })
  assert.ok(e.id)
  assert.equal(e.marks && Object.keys(e.marks).length, 0)

  // отметки: валидные username проходят, чужие — 400
  const marks = {
    s1: { status: 'present' as const },
    s2: { status: 'late' as const, note: 'опоздал на 15 мин' },
  }
  const updated = await store.updateAttendance(teacher, SLUG, e.id, { marks })
  assert.equal(updated.marks.s1?.status, 'present')
  assert.equal(updated.marks.s2?.note, 'опоздал на 15 мин')
  await assert.rejects(
    store.updateAttendance(teacher, SLUG, e.id, { marks: { ghost: { status: 'present' } } }),
    /составе курса/,
  )

  // список: сортировка по дате desc
  await store.createAttendance(teacher, SLUG, { date: '2026-11-27' })
  const list = await store.listAttendance(teacher, SLUG)
  assert.equal(list.length, 2)
  assert.equal(list[0]!.date, '2026-11-27')

  // права: ученик видит журнал (perm есть у student? нет — должен быть 403)
  await assert.rejects(store.listAttendance(s1, SLUG))
  // чужой учитель не управляет
  await assert.rejects(store.createAttendance(outsider, SLUG, { date: '2026-11-28' }))
  // админ видит и управляет
  const adminList = await store.listAttendance(admin, SLUG)
  assert.equal(adminList.length, 2)

  // редактирование полей + удаление
  const e2 = await store.updateAttendance(teacher, SLUG, e.id, { title: null, comment: 'новый коммент' })
  assert.equal(e2.title, undefined)
  assert.equal(e2.comment, 'новый коммент')
  await store.deleteAttendance(teacher, SLUG, e.id)
  assert.equal((await store.listAttendance(teacher, SLUG)).length, 1)
  await assert.rejects(store.deleteAttendance(teacher, SLUG, e.id))
})

test('schedule: CRUD + групповая видимость + права', async () => {
  // пустое расписание
  assert.deepEqual((await store.getSchedule(teacher, SLUG)).slots, [])

  // группа и слоты: общий, групповой, «без группы»
  const g = await store.createGroup(teacher, SLUG, { title: 'Поток А', members: [s1.username] })
  const saved = await store.updateSchedule(teacher, SLUG, [
    { weekday: 5, time: '17:00', durationMin: 60, groups: [] },
    { weekday: 3, time: '18:00', durationMin: 90, groups: [g.id], note: 'поток А' },
    { weekday: 1, time: '18:00', durationMin: 90, groups: ['public'], note: 'общее' },
  ])
  assert.equal(saved.slots.length, 3)
  assert.ok(saved.slots.every(s => s.id))
  // сортировка пн → вс
  assert.deepEqual(saved.slots.map(s => s.weekday), [1, 3, 5])

  // учитель видит все слоты, включая «без группы»
  assert.equal((await store.getSchedule(teacher, SLUG)).slots.length, 3)

  // s1 состоит в группе: public + групповой слот, «без группы» скрыт
  const s1slots = (await store.getSchedule(s1, SLUG)).slots
  assert.equal(s1slots.length, 2)
  assert.ok(s1slots.some(s => s.groups.includes(g.id)))

  // s2 без группы: только public
  const s2slots = (await store.getSchedule(s2, SLUG)).slots
  assert.equal(s2slots.length, 1)
  assert.deepEqual(s2slots[0]!.groups, ['public'])

  // валидация
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ weekday: 8, time: '18:00', durationMin: 60 }]),
  )
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ weekday: 1, time: '25:00', durationMin: 60 }]),
  )
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ weekday: 1, time: '18:00', durationMin: 2 }]),
  )
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ weekday: 1, time: '18:00', durationMin: 60, groups: ['nope'] }]),
  )

  // права: ученик не управляет, чужой учитель не видит
  await assert.rejects(store.updateSchedule(s1, SLUG, []))
  await assert.rejects(store.getSchedule(outsider, SLUG))

  // id слотов сохраняются при повторном PUT
  const again = await store.updateSchedule(teacher, SLUG, saved.slots)
  assert.deepEqual(again.slots.map(s => s.id), saved.slots.map(s => s.id))

  // удаление группы отвязывает слот → groups=[] → ученикам скрыт
  await store.deleteGroup(teacher, SLUG, g.id)
  assert.equal((await store.getSchedule(s1, SLUG)).slots.length, 1)
})

test('schedule: повторяемость once/daily/weekly', async () => {
  const saved = await store.updateSchedule(teacher, SLUG, [
    { repeat: 'once', date: '2026-12-24', time: '12:00', durationMin: 45, groups: ['public'] },
    { repeat: 'daily', time: '08:00', durationMin: 15, groups: ['public'] },
    { repeat: 'weekly', weekday: 2, time: '18:00', durationMin: 90, groups: ['public'] },
  ])
  assert.equal(saved.slots.length, 3)
  const byId = Object.fromEntries(saved.slots.map(s => [s.repeat, s]))
  assert.equal(byId.once?.date, '2026-12-24')
  assert.equal(byId.weekly?.weekday, 2)
  assert.equal(byId.daily?.weekday, undefined)

  // обязательные поля повторения
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ repeat: 'once', time: '12:00', durationMin: 45 }]),
  )
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ repeat: 'weekly', time: '12:00', durationMin: 45 }]),
  )
  // monthly убран из модели
  await assert.rejects(
    store.updateSchedule(teacher, SLUG, [{ repeat: 'monthly' as never, time: '12:00', durationMin: 45 }]),
  )
})
