/**
 * Демо-API: реализация wire-протокола /api/* поверх DemoState.
 * Возвращает { status, body } — плагин заворачивает в Response.
 * Структуры ответов повторяют серверные эндпоинты (server/api/**).
 */
import type {
  Assignment,
  AssignmentSummary,
  AttendanceEntry,
  CourseGroup,
  CoursePageData,
  CourseSummary,
  Gradebook,
  GradebookSection,
  Material,
  MaterialSummary,
  Quiz,
  QuizAttempt,
  QuizQuestion,
  RoleDef,
  ScheduleSlot,
  StreamComment,
  StreamFeedPost,
  Submission,
  SubmissionComment,
  SubmissionVersion,
  UserActivity,
  UserPublic,
} from '#shared/types'
import { demoState, persist, recordActivity } from './state'
import { canOnCourse, canPlatform, canSeeCourse, listRoleDefs } from './perm'
import { renderMd } from './md'
import { slugify } from '../../../server/lib/slug'
import type { DemoAssignment, DemoCourse, DemoMaterial, DemoStreamPost, DemoUser } from './types'

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
const err = (status: number, message: string): never => { throw new HttpError(status, message) }

const PUB = 'public'

// ---------- helpers ----------

function actor(): UserPublic {
  const s = demoState()
  const u = s.users.find(x => x.username === s.session)
  if (!u) err(401, 'Требуется вход')
  recordActivity(u.username)
  return u
}

function optionalActor(): UserPublic | null {
  const s = demoState()
  return s.users.find(x => x.username === s.session) ?? null
}

function userBy(username: string): DemoUser | undefined {
  return demoState().users.find(u => u.username === username)
}

function pseudonym(username: string): string {
  return userBy(username)?.pseudonym ?? username
}

function courseBy(slug: string): DemoCourse | undefined {
  return demoState().courses.find(c => c.slug === slug)
}

function requireCourse(slug: string): DemoCourse {
  const c = courseBy(slug)
  if (!c) err(404, 'Курс не найден')
  return c!
}

/** Курс, видимый actor (404 как у сервера — не палим существование). */
function courseFor(actor: UserPublic, slug: string): DemoCourse {
  const c = requireCourse(slug)
  if (!canSeeCourse(actor, c)) err(404, 'Курс не найден')
  return c
}

function materialBy(c: DemoCourse, idOrSlug: string): DemoMaterial | undefined {
  return c.materials.find(m => m.id === idOrSlug || m.slug === idOrSlug)
}

function requireMaterial(c: DemoCourse, idOrSlug: string): DemoMaterial {
  const m = materialBy(c, idOrSlug)
  if (!m) err(404, 'Материал не найден')
  return m!
}

function assignmentBy(c: DemoCourse, idOrSlug: string): DemoAssignment | undefined {
  return c.assignments.find(a => a.id === idOrSlug || a.slug === idOrSlug)
}

function requireAssignment(c: DemoCourse, idOrSlug: string): DemoAssignment {
  const a = assignmentBy(c, idOrSlug)
  if (!a) err(404, 'Задание не найдено')
  return a!
}

function quizBy(m: DemoMaterial, quizId: string) {
  const q = m.quizzes.find(x => x.id === quizId)
  if (!q) err(404, 'Проверка не найдена')
  return q!
}

function streamPostBy(c: DemoCourse, postId: string): DemoStreamPost | undefined {
  return c.stream.find(p => p.id === postId)
}

/** Группы пользователя в курсе (для проверки видимости groups). */
function userGroupIds(c: DemoCourse, username: string): Set<string> {
  return new Set(c.groups.filter(g => g.members.includes(username)).map(g => g.id))
}

/** Видимость сущности с groups: менеджер видит всё, остальные — public/свои группы. */
function visibleGroups(groups: string[] | undefined, c: DemoCourse, actor: UserPublic, isManager: boolean): boolean {
  const g = groups?.length ? groups : [PUB]
  if (isManager) return true
  if (g.includes(PUB)) return true
  const mine = userGroupIds(c, actor.username)
  return g.some(x => mine.has(x))
}

function linkTitlesOf(c: DemoCourse): Record<string, string> {
  const map: Record<string, string> = {}
  for (const m of c.materials) map[m.slug] = m.title
  return map
}

function materialApi(m: DemoMaterial, c: DemoCourse): Material {
  const { html, toc } = renderMd(m.content, {
    courseSlug: c.slug,
    materialSlug: m.slug,
    linkTitles: linkTitlesOf(c),
    attachments: m.attachments,
  })
  return {
    id: m.id, slug: m.slug, title: m.title, type: m.type,
    createdAt: m.createdAt, updatedAt: m.updatedAt,
    payload: { content: m.content, attachments: m.attachments, links: m.links },
    html, toc, groups: m.groups,
  }
}

function materialSummary(m: DemoMaterial): MaterialSummary {
  return { id: m.id, slug: m.slug, title: m.title, type: m.type, updatedAt: m.updatedAt, groups: m.groups }
}

function toCourse(c: DemoCourse) {
  return {
    slug: c.slug, title: c.title, description: c.description,
    teacher: c.teacher, gradingScale: c.gradingScale,
    createdAt: c.createdAt, students: c.students,
  }
}

function assignmentApi(a: DemoAssignment, c: DemoCourse, actor: UserPublic): Assignment {
  const isManager = canOnCourse(actor, 'assignments.create', c)
  const { html } = renderMd(a.descriptionMd, {
    courseSlug: c.slug, materialSlug: a.slug, linkTitles: linkTitlesOf(c),
  })
  const overrides = (a as unknown as { resubmitOverrides?: Record<string, boolean> }).resubmitOverrides ?? {}
  const effOverride = overrides[actor.username]
  const canResubmit = effOverride ?? a.allowResubmit
  const audienceNames = isManager ? a.audience.map(pseudonym) : undefined
  return {
    id: a.id, slug: a.slug, title: a.title, type: a.type, audience: a.audience,
    status: a.status, due: a.due, maxPoints: a.maxPoints,
    createdAt: a.createdAt, updatedAt: a.updatedAt,
    description: a.descriptionMd, html,
    allowResubmit: a.allowResubmit,
    resubmitOverrides: isManager ? overrides : {},
    canResubmit,
    links: a.links, groups: a.groups,
    ...(isManager ? { audienceNames } : {}),
  }
}

function submissionApi(s: Submission & { comments?: SubmissionComment[] }): Submission {
  const { comments: _c, ...rest } = s as Submission & { comments?: SubmissionComment[] }
  const html = renderMd(s.answer, { courseSlug: '-', materialSlug: 'sub' }).html
  return { ...rest, html, attachments: s.attachments ?? [] }
}

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

// ---------- grading (копия server/adapters gradeQuizAttempt) ----------

const normText = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru')

function gradeQuiz(q: Quiz, answers: Record<string, unknown>) {
  const results: Record<string, { correct: boolean, score: number }> = {}
  let score = 0
  let total = 0
  for (const qu of q.questions) {
    total += qu.points
    const given = answers[qu.id]
    let qScore = 0
    let correct = false
    switch (qu.type) {
      case 'single':
      case 'truefalse': {
        correct = given === qu.correct
        qScore = correct ? qu.points : 0
        break
      }
      case 'multi': {
        const want = new Set(Array.isArray(qu.correct) ? qu.correct : [qu.correct].filter(Boolean) as string[])
        const got = new Set(Array.isArray(given) ? given as string[] : [])
        const tp = [...got].filter(x => want.has(x)).length
        const fp = [...got].filter(x => !want.has(x)).length
        const frac = want.size ? Math.max(0, Math.min(1, (tp - fp) / want.size)) : 0
        correct = tp === want.size && fp === 0
        qScore = Math.round(qu.points * frac * 100) / 100
        break
      }
      case 'text': {
        const want = (qu.accepted ?? []).map(normText)
        // только строка: массив/объект не должны «пройти» проверку через String()
        const g = typeof given === 'string' ? normText(given) : ''
        correct = want.length > 0 && want.includes(g)
        qScore = correct ? qu.points : 0
        break
      }
      case 'fill': {
        const blanks = qu.blanks ?? []
        const givenArr = Array.isArray(given) ? given as string[] : typeof given === 'string' ? [given] : []
        let ok = blanks.length > 0
        for (let i = 0; i < blanks.length; i++) {
          const want = blanks[i]!.answers.map(normText)
          const g = normText(String(givenArr[i] ?? ''))
          if (!want.includes(g)) { ok = false; break }
        }
        correct = ok
        qScore = ok ? qu.points : 0
        break
      }
      case 'order': {
        const want = qu.correctOrder ?? []
        const got = Array.isArray(given) ? given as string[] : []
        if (want.length && JSON.stringify(got) === JSON.stringify(want)) {
          correct = true
          qScore = qu.points
        } else {
          const n = want.length
          const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(got.length + 1).fill(0))
          for (let i = 1; i <= n; i++) {
            for (let j = 1; j <= got.length; j++) {
              dp[i]![j] = want[i - 1] === got[j - 1] ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!)
            }
          }
          const lcs = dp[n]![got.length]!
          qScore = Math.round(qu.points * (lcs / n) * 100) / 100
        }
        break
      }
    }
    score += qScore
    results[qu.id] = {
      correct,
      score: qScore,
      ...(!correct && qu.type === 'text' && qu.revealOnWrong
        ? { answer: (qu.accepted ?? []).join(' / ') }
        : {}),
    }
  }
  return {
    attempt: {
      submittedAt: new Date().toISOString(),
      answers,
      score: Math.round(score * 100) / 100,
      total,
    } as QuizAttempt,
    results,
  }
}

// ---------- gradebook ----------

function buildGradebook(c: DemoCourse, actor: UserPublic): Gradebook {
  const isManager = canOnCourse(actor, 'submissions.view.all', c)
  const assignments = c.assignments
    .filter(a => a.status === 'published' && visibleGroups(a.groups, c, actor, isManager))
    .map(a => ({ slug: a.slug, id: a.id, title: a.title, due: a.due }))
  const students = isManager ? c.students : c.students.filter(u => u === actor.username)
  const rows = students.map((username) => {
    const cells = c.assignments
      .filter(a => a.status === 'published')
      .map((a) => {
        const sub = a.submissions[username]
        return {
          assignmentSlug: a.slug,
          assignmentId: a.id,
          status: (sub?.status ?? 'none') as 'none' | 'submitted' | 'returned',
          grade: sub?.grade ?? null,
          maxPoints: a.maxPoints,
          submittedAt: sub?.submittedAt ?? null,
          updatedAt: sub?.updatedAt ?? null,
        }
      })
    return { student: username, name: pseudonym(username), mine: username === actor.username, cells }
  })
  return { assignments, rows, canSeeAll: isManager }
}

// ---------- router ----------

interface Req { method: string, path: string, query: URLSearchParams, body: unknown }

export async function handleDemoApi(req: Req): Promise<{ status: number, body: unknown }> {
  const { method, path, query, body } = req
  const seg = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean)
  // seg: ['api', ...rest]
  if (seg[0] !== 'api') err(404, 'Not found')
  const r = seg.slice(1)

  try {
    return { status: 200, body: await route(method, r, query, body) }
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, body: { message: e.message, statusCode: e.status } }
    console.error('[demo-api]', e)
    return { status: 500, body: { message: 'Внутренняя ошибка демо', statusCode: 500 } }
  }
}

async function route(method: string, r: string[], query: URLSearchParams, body: unknown): Promise<unknown> {
  const [a, b, c, d, e] = r

  // ===== auth / setup =====
  if (a === 'setup' && method === 'GET') {
    return { available: false, configured: true }
  }
  if (a === 'auth') {
    if (b === 'me' && method === 'GET') {
      const u = optionalActor()
      return { user: u }
    }
    if (b === 'login' && method === 'POST') {
      const { username, password } = (body ?? {}) as { username?: string, password?: string }
      const s = demoState()
      const u = s.users.find(x => x.username === username)
      // демо: для demo-* любой непустой пароль подходит
      if (!u || !password) err(401, 'Неверный логин или пароль')
      s.session = u.username
      persist()
      recordActivity(u.username)
      return { user: u }
    }
    if (b === 'logout' && method === 'POST') {
      demoState().session = null
      persist()
      return { ok: true }
    }
    if (b === 'qr' && method === 'POST') {
      err(401, 'QR-вход в демо недоступен')
    }
  }

  // ===== material types =====
  if (a === 'material-types' && method === 'GET') {
    actor()
    return { types: [{ id: 'doc', title: 'Конспект (markdown)' }] }
  }

  // ===== md preview =====
  if (a === 'md' && b === 'render' && method === 'POST') {
    actor()
    const { content = '', course = '', material } = (body ?? {}) as Record<string, string>
    const linkTitles: Record<string, string> = {}
    const c = course ? courseBy(course) : undefined
    if (c) Object.assign(linkTitles, linkTitlesOf(c))
    const courseSlug = c?.slug ?? 'demo'
    const materialSlug = material ?? 'preview'
    return renderMd(content, { courseSlug, materialSlug, linkTitles })
  }

  // ===== link stats / go =====
  if (a === 'courses' && c === 'link-stats' && method === 'GET') {
    actor()
    return { stats: [] }
  }
  if (a === 'courses' && b && c === 'go') {
    actor()
    err(404, 'Трекинг ссылок в демо отключён')
  }
  if (a === 'link-title') {
    actor()
    return { title: '' }
  }

  // ===== users =====
  if (a === 'users' && b === 'activity' && method === 'GET') {
    const u = actor()
    if (!canPlatform(u, 'users.activity.view')) err(403, 'Недостаточно прав')
    const s = demoState()
    const out: Record<string, UserActivity> = {}
    for (const [name, rec] of Object.entries(s.activity)) {
      const usr = userBy(name)
      if (usr) out[name] = { ...rec }
    }
    return { activity: out }
  }
  if (a === 'users') {
    const u = actor()
    if (method === 'GET' && !b) {
      if (!canPlatform(u, 'users.view.platform')) err(403, 'Недостаточно прав')
      const s = demoState()
      const q = (query.get('q') ?? '').toLowerCase()
      const role = query.get('role') ?? ''
      const courseSlug = query.get('course') ?? ''
      const group = query.get('group') ?? ''
      const page = Math.max(1, Number(query.get('page') ?? 1))
      const pageSize = Math.min(100, Math.max(1, Number(query.get('pageSize') ?? 20)))

      const memberships: Record<string, { slug: string, title: string, groups: string[] }[]> = {}
      for (const usr of s.users) memberships[usr.username] = []
      for (const course of s.courses) {
        for (const uname of course.students) {
          memberships[uname]?.push({
            slug: course.slug, title: course.title,
            groups: s.courses.find(x => x.slug === course.slug)!.groups
              .filter(g => g.members.includes(uname)).map(g => g.title),
          })
        }
      }

      let list = s.users.filter(usr =>
        (!q || usr.username.toLowerCase().includes(q) || usr.pseudonym.toLowerCase().includes(q))
        && (!role || usr.role === role)
        && (!courseSlug || (memberships[usr.username] ?? []).some(m => m.slug === courseSlug))
        && (!group || (memberships[usr.username] ?? []).some(m => m.groups.includes(group))),
      )
      const total = list.length
      list = list.slice((page - 1) * pageSize, page * pageSize)
      return {
        users: list.map(({ password: _p, ...rest }) => rest),
        total, page, pageSize, memberships,
        options: {
          courses: s.courses.map(c => ({ slug: c.slug, title: c.title })),
          groups: [...new Set(s.courses.flatMap(c => c.groups.map(g => g.title)))],
        },
      }
    }
    if (method === 'POST' && !b) {
      const inp = (body ?? {}) as { username?: string, password?: string, pseudonym?: string, role?: string }
      if (!canPlatform(u, 'users.create.role.any') && !canPlatform(u, 'users.create.student')) {
        err(403, 'Недостаточно прав')
      }
      const s = demoState()
      if (!inp.username || s.users.some(x => x.username === inp.username)) err(409, 'Логин занят')
      const nu: DemoUser = {
        username: inp.username, pseudonym: inp.pseudonym || inp.username,
        role: inp.role ?? 'student', createdAt: new Date().toISOString(),
      }
      s.users.push(nu)
      persist()
      return nu
    }
    if (b) {
      const target = userBy(b)
      if (!target) err(404, 'Пользователь не найден')
      if (method === 'PATCH') {
        if (!canPlatform(u, 'users.manage')) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { pseudonym?: string, role?: string }
        if (inp.pseudonym) target.pseudonym = inp.pseudonym
        if (inp.role) target.role = inp.role
        persist()
        const { password: _p, ...rest } = target
        return rest
      }
      if (c === 'password' && method === 'POST') {
        if (!canPlatform(u, 'users.manage') && target.username !== u.username) err(403, 'Недостаточно прав')
        persist()
        return { ok: true }
      }
      if (c === 'qr' && method === 'POST') {
        if (!canPlatform(u, 'users.qr.generate')) err(403, 'Недостаточно прав')
        const token = `demo-qr-${newId('t')}`
        return { token, expiresAt: new Date(Date.now() + 600_000).toISOString(), bases: [''] }
      }
    }
  }

  // ===== roles =====
  if (a === 'roles') {
    const u = actor()
    if (!canPlatform(u, 'roles.manage') && method !== 'GET') err(403, 'Недостаточно прав')
    const s = demoState()
    const overrides = (s as unknown as { roleOverrides?: Record<string, RoleDef> }).roleOverrides ?? {}
    if (method === 'GET' && !b) {
      const builtin = listRoleDefs()
      const customs = Object.values(overrides).filter(r => !builtin.some(x => x.name === r.name))
      const merged = builtin.map(r => overrides[r.name] ?? r)
      return { roles: [...merged, ...customs] }
    }
    if (method === 'POST' && !b) {
      const inp = (body ?? {}) as { name?: string, title?: string, scope?: RoleDef['scope'], permissions?: string[] }
      if (!inp.name) err(400, 'Укажите название роли')
      const def: RoleDef = {
        name: inp.name, title: inp.title ?? inp.name,
        scope: inp.scope ?? 'none', permissions: inp.permissions ?? [], builtin: false,
      }
      ;(s as unknown as { roleOverrides: Record<string, RoleDef> }).roleOverrides = {
        ...overrides, [inp.name]: def,
      }
      persist()
      return def
    }
    if (b) {
      if (method === 'PATCH') {
        const inp = (body ?? {}) as Partial<RoleDef>
        const cur = overrides[b] ?? listRoleDefs().find(r => r.name === b)
        if (!cur) err(404, 'Роль не найдена')
        const def = { ...cur, ...inp, name: b }
        ;(s as unknown as { roleOverrides: Record<string, RoleDef> }).roleOverrides = { ...overrides, [b]: def }
        persist()
        return def
      }
      if (method === 'DELETE') {
        const next = Object.fromEntries(Object.entries(overrides).filter(([k]) => k !== b))
        ;(s as unknown as { roleOverrides: Record<string, RoleDef> }).roleOverrides = next
        persist()
        return { ok: true }
      }
    }
  }

  // ===== courses =====
  if (a === 'courses') {
    if (method === 'GET' && !b) {
      const u = actor()
      const list: CourseSummary[] = demoState().courses
        .filter(c => canSeeCourse(u, c))
        .map(c => ({
          slug: c.slug, title: c.title, teacher: c.teacher,
          studentCount: c.students.length,
        }))
        .sort((x, y) => x.title.localeCompare(y.title, 'ru'))
      return { courses: list }
    }
    if (method === 'POST' && !b) {
      const u = actor()
      if (!canPlatform(u, 'courses.create')) err(403, 'Недостаточно прав')
      const inp = (body ?? {}) as { title?: string, description?: string }
      if (!inp.title?.trim()) err(400, 'Укажите название курса')
      const s = demoState()
      const slug = slugify(inp.title) || `course-${Date.now().toString(36)}`
      if (s.courses.some(c => c.slug === slug)) err(409, 'Такой курс уже есть')
      const c: DemoCourse = {
        slug, title: inp.title.trim(), description: inp.description ?? '',
        teacher: u.username, gradingScale: { type: 'grade5' },
        createdAt: new Date().toISOString(), students: [],
        materials: [], assignments: [], stream: [], attendance: [], groups: [],
        schedule: { slots: [] },
      }
      s.courses.push(c)
      persist()
      return { course: toCourse(c) }
    }
    if (b) {
      const u = actor()
      const course = courseFor(u, b)
      // cover — в демо нет файлов обложек
      if (c === 'cover') err(404, 'Не найдено')
      if (method === 'GET' && !c) {
        const flags = {
          canManage: canOnCourse(u, 'courses.manage', course),
          canMaterials: canOnCourse(u, 'materials.edit', course),
          canAssignments: canOnCourse(u, 'assignments.create', course),
          canViewRoster: canOnCourse(u, 'courses.roster.view', course),
          canViewAttendance: canOnCourse(u, 'courses.attendance.view', course),
          canManageAttendance: canOnCourse(u, 'courses.attendance.manage', course),
          canViewSchedule: canOnCourse(u, 'schedule.view', course),
          canManageSchedule: canOnCourse(u, 'schedule.manage', course),
        }
        const data: CoursePageData = { course: toCourse(course), ...flags }
        return data
      }
      if (method === 'PATCH' && !c) {
        if (!canOnCourse(u, 'courses.manage', course)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as Partial<DemoCourse>
        if (inp.title !== undefined) course.title = inp.title
        if (inp.description !== undefined) course.description = inp.description
        if (inp.gradingScale !== undefined) course.gradingScale = inp.gradingScale
        persist()
        return { course: toCourse(course) }
      }
      if (method === 'DELETE' && !c) {
        if (u.role !== 'admin' && course.teacher !== u.username) err(403, 'Недостаточно прав')
        const s = demoState()
        s.courses = s.courses.filter(x => x !== course)
        persist()
        return { ok: true }
      }
    }
  }

  // ===== course sub-resources =====
  if (a === 'courses' && b && c) {
    const u = actor()
    const sub = courseFor(u, b)

    // --- roster ---
    if (d === undefined && c === 'roster') {
      if (method === 'GET') {
        if (!canOnCourse(u, 'courses.roster.view', sub)) err(403, 'Нет доступа к составу курса')
        return {
          roster: sub.students
            .map(uname => userBy(uname))
            .filter(Boolean)
            .map(x => ({ username: x!.username, pseudonym: x!.pseudonym })),
        }
      }
      if (method === 'POST') {
        if (!canOnCourse(u, 'courses.roster.manage', sub)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { username?: string, usernames?: string[] }
        const list = inp.usernames ?? (inp.username ? [inp.username] : [])
        for (const uname of list) {
          if (userBy(uname) && !sub.students.includes(uname)) sub.students.push(uname)
        }
        persist()
        return { course: toCourse(sub) }
      }
    }

    // --- roster candidates ---
    if (d === 'roster-candidates' || (c === 'roster-candidates')) {
      // /api/courses/<slug>/roster-candidates
      if (method === 'GET') {
        if (!canOnCourse(u, 'courses.roster.manage', sub)) err(403, 'Недостаточно прав')
        const candidates = demoState().users
          .filter(x => x.role === 'student' && !sub.students.includes(x.username))
          .map(x => ({ username: x.username, pseudonym: x.pseudonym }))
        return { candidates }
      }
    }

    // --- groups ---
    if (c === 'groups') {
      if (method === 'GET' && !d) return sub.groups
      if (method === 'POST' && !d) {
        if (!canOnCourse(u, 'courses.roster.manage', sub)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { title?: string, members?: string[] }
        const g: CourseGroup = {
          id: newId('grp'), title: inp.title ?? 'Группа',
          members: (inp.members ?? []).filter(m => sub.students.includes(m)),
          createdAt: new Date().toISOString(),
        }
        sub.groups.push(g)
        persist()
        return g
      }
      if (d && method === 'PATCH') {
        if (!canOnCourse(u, 'courses.roster.manage', sub)) err(403, 'Недостаточно прав')
        const g = sub.groups.find(x => x.id === d)
        if (!g) err(404, 'Группа не найдена')
        const inp = (body ?? {}) as { title?: string, members?: string[] }
        if (inp.title !== undefined) g.title = inp.title
        if (inp.members !== undefined) g.members = inp.members.filter(m => sub.students.includes(m))
        persist()
        return g
      }
      if (d && method === 'DELETE') {
        if (!canOnCourse(u, 'courses.roster.manage', sub)) err(403, 'Недостаточно прав')
        sub.groups = sub.groups.filter(x => x.id !== d)
        // отвязка groups у контента — в демо просто удаляем
        persist()
        return { ok: true }
      }
    }

    // --- attendance ---
    if (c === 'attendance') {
      if (method === 'GET' && !d) {
        if (!canOnCourse(u, 'courses.attendance.view', sub)) err(403, 'Нет доступа к журналу')
        const roster = sub.students.map(uname => ({ username: uname, pseudonym: pseudonym(uname) }))
        const entries = [...sub.attendance].sort((x, y) => y.date.localeCompare(x.date))
        return { entries, roster }
      }
      if (method === 'POST' && !d) {
        if (!canOnCourse(u, 'courses.attendance.manage', sub)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { date?: string, title?: string, comment?: string }
        if (!inp.date) err(400, 'Укажите дату')
        const entry: AttendanceEntry = {
          id: newId('att'), date: inp.date, title: inp.title, comment: inp.comment,
          marks: {}, author: u.username,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        }
        sub.attendance.push(entry)
        persist()
        return entry
      }
      if (d && method === 'PATCH') {
        if (!canOnCourse(u, 'courses.attendance.manage', sub)) err(403, 'Недостаточно прав')
        const entry = sub.attendance.find(x => x.id === d)
        if (!entry) err(404, 'Запись не найдена')
        const inp = (body ?? {}) as Partial<AttendanceEntry>
        if (inp.date !== undefined) entry.date = inp.date
        if (inp.title !== undefined) entry.title = inp.title ?? undefined
        if (inp.comment !== undefined) entry.comment = inp.comment ?? undefined
        if (inp.marks !== undefined) {
          // валидация: только ученики курса
          entry.marks = Object.fromEntries(
            Object.entries(inp.marks).filter(([uname]) => sub.students.includes(uname)),
          )
        }
        entry.updatedAt = new Date().toISOString()
        persist()
        return entry
      }
      if (d && method === 'DELETE') {
        if (!canOnCourse(u, 'courses.attendance.manage', sub)) err(403, 'Недостаточно прав')
        sub.attendance = sub.attendance.filter(x => x.id !== d)
        persist()
        return { ok: true }
      }
    }

    // --- schedule ---
    if (c === 'schedule') {
      if (method === 'GET' && !d) {
        if (!canOnCourse(u, 'schedule.view', sub)) err(403, 'Нет доступа к расписанию')
        const isManager = canOnCourse(u, 'schedule.manage', sub)
        const mine = userGroupIds(sub, u.username)
        const rank = (s: ScheduleSlot) => ({ weekly: 0, daily: 1, once: 2 })[s.repeat ?? 'weekly']
        const slots = [...(sub.schedule?.slots ?? [])]
          .filter(s => {
            const g = s.groups ?? []
            // [] = «без группы» — ученикам скрыто (как на сервере)
            return isManager || g.includes(PUB) || g.some(x => mine.has(x))
          })
          .sort((x, y) =>
            rank(x) - rank(y)
            || (x.weekday ?? 0) - (y.weekday ?? 0)
            || x.time.localeCompare(y.time))
        return { slots }
      }
      if (method === 'PUT' && !d) {
        if (!canOnCourse(u, 'schedule.manage', sub)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { slots?: Array<Partial<ScheduleSlot>> }
        const knownGroups = new Set([PUB, ...sub.groups.map(g => g.id)])
        const REPEATS = ['once', 'daily', 'weekly'] as const
        const COLORS = new Set(['blue', 'green', 'amber', 'red', 'violet', 'gray'])
        const slots: ScheduleSlot[] = (inp.slots ?? []).map((s) => {
          const repeat = s.repeat ?? 'weekly'
          if (!REPEATS.includes(repeat)) err(400, 'Повторяемость: once|daily|weekly')
          if (typeof s.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time)) {
            err(400, 'Время: формат ЧЧ:ММ')
          }
          if (!Number.isInteger(s.durationMin) || (s.durationMin ?? 0) < 5 || (s.durationMin ?? 0) > 600) {
            err(400, 'Длительность: от 5 до 600 минут')
          }
          if (repeat === 'weekly' && (!Number.isInteger(s.weekday) || (s.weekday ?? 0) < 1 || (s.weekday ?? 0) > 7)) {
            err(400, 'День недели: 1 (пн) … 7 (вс)')
          }
          if (repeat === 'once' && (typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date))) {
            err(400, 'Дата: ГГГГ-ММ-ДД')
          }
          if ((s.groups ?? []).some(g => !knownGroups.has(g))) err(400, 'Неизвестная группа')
          if (s.color !== undefined && !COLORS.has(s.color)) err(400, 'Неизвестный цвет')
          const groups = [...new Set(s.groups ?? [PUB])]
          return {
            id: typeof s.id === 'string' && s.id ? s.id : newId('slot'),
            repeat,
            ...(repeat === 'weekly' ? { weekday: s.weekday! } : {}),
            ...(repeat === 'once' ? { date: s.date! } : {}),
            time: s.time!,
            durationMin: s.durationMin!,
            groups,
            ...(s.color ? { color: s.color } : {}),
            ...(s.note?.trim() ? { note: s.note.trim().slice(0, 200) } : {}),
          }
        })
        const rank = (s: ScheduleSlot) => ({ weekly: 0, daily: 1, once: 2 })[s.repeat]
        sub.schedule = {
          slots: slots.sort((x, y) =>
            rank(x) - rank(y)
            || (x.weekday ?? 0) - (y.weekday ?? 0)
            || x.time.localeCompare(y.time)),
        }
        persist()
        return sub.schedule
      }
    }

    // --- grades (course) ---
    if (c === 'grades' && method === 'GET') {
      return buildGradebook(sub, u)
    }

    // --- stream ---
    if (c === 'stream') {
      if (method === 'GET' && !d) {
        const isManager = canOnCourse(u, 'courses.manage', sub)
        return sub.stream
          .filter(p => visibleGroups(p.groups, sub, u, isManager))
          .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
          .map(({ comments: _c2, ...p }) => p)
      }
      if (method === 'POST' && !d) {
        const inp = (body ?? {}) as { text?: string, groups?: string[] }
        if (!inp.text?.trim()) err(400, 'Пустой пост')
        const post: DemoStreamPost = {
          id: newId('post'), author: u.username, text: inp.text,
          html: renderMd(inp.text, { courseSlug: sub.slug, materialSlug: 'stream' }).html,
          createdAt: new Date().toISOString(), lastCommentAt: null,
          groups: inp.groups?.length ? inp.groups : [PUB],
          comments: [],
        }
        sub.stream.push(post)
        persist()
        const { comments: _c3, ...rest } = post
        return rest
      }
      if (d) {
        const post = streamPostBy(sub, d)
        if (!post) err(404, 'Пост не найден')
        if (c === 'comments' || e === 'comments') {
          if (method === 'GET') return post.comments
          if (method === 'POST') {
            const inp = (body ?? {}) as { text?: string }
            if (!inp.text?.trim()) err(400, 'Пустой комментарий')
            const cm: StreamComment = {
              id: newId('cm'), author: u.username, text: inp.text,
              html: renderMd(inp.text, { courseSlug: sub.slug, materialSlug: 'stream' }).html,
              createdAt: new Date().toISOString(),
            }
            post.comments.push(cm)
            post.lastCommentAt = cm.createdAt
            persist()
            return cm
          }
        }
      }
    }

    // --- topics / materials ---
    if (c === 'topics') {
      const isManager = canOnCourse(u, 'materials.edit', sub)
      if (method === 'GET' && !d) {
        return {
          materials: sub.materials
            .filter(m => visibleGroups(m.groups, sub, u, isManager))
            .map(materialSummary),
        }
      }
      if (method === 'POST' && !d) {
        if (!canOnCourse(u, 'materials.create', sub)) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as { title?: string, type?: string, content?: string }
        if (!inp.title?.trim()) err(400, 'Укажите название')
        const m: DemoMaterial = {
          id: newId('m'), slug: slugify(inp.title), title: inp.title.trim(),
          type: inp.type ?? 'doc', createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(), groups: [PUB],
          content: inp.content ?? '', attachments: [], links: [], quizzes: [],
        }
        sub.materials.push(m)
        persist()
        return { material: materialApi(m, sub) }
      }
      if (d) {
        const m = requireMaterial(sub, d)
        if (!visibleGroups(m.groups, sub, u, isManager)) err(404, 'Материал не найден')
        // attachments — файлов нет в демо
        if (e === 'attachments') err(404, 'Вложения в демо недоступны')
        if (e === 'quizzes') {
          return handleQuizzes(method, r.slice(5), body, u, sub, m)
        }
        if (method === 'GET' && !e) return { material: materialApi(m, sub) }
        if (method === 'PATCH' && !e) {
          if (!isManager) err(403, 'Недостаточно прав')
          const inp = (body ?? {}) as Partial<DemoMaterial>
          if (inp.title !== undefined) { m.title = inp.title; m.slug = slugify(inp.title) || m.slug }
          if (inp.content !== undefined) m.content = inp.content
          if (inp.links !== undefined) m.links = inp.links
          if (inp.groups !== undefined) m.groups = inp.groups
          m.updatedAt = new Date().toISOString()
          persist()
          return { material: materialApi(m, sub) }
        }
        if (method === 'DELETE' && !e) {
          if (!isManager) err(403, 'Недостаточно прав')
          sub.materials = sub.materials.filter(x => x !== m)
          persist()
          return { ok: true }
        }
      }
    }

    // --- assignments ---
    if (c === 'assignments') {
      const isManager = canOnCourse(u, 'assignments.create', sub)
      if (method === 'GET' && !d) {
        const out: AssignmentSummary[] = []
        for (const a of sub.assignments) {
          if (!visibleGroups(a.groups, sub, u, isManager)) continue
          if (a.type === 'private' && !isManager && !a.audience.includes(u.username)) continue
          if (!isManager && a.status !== 'published') continue
          const subm = a.submissions[u.username]
          const lastCm = subm?.comments?.at(-1)?.createdAt ?? null
          out.push({
            id: a.id, slug: a.slug, title: a.title, type: a.type, status: a.status,
            due: a.due,
            submissionCount: Object.keys(a.submissions).length,
            ...(isManager ? {} : {
              myStatus: subm?.status ?? 'none',
              myGrade: subm?.grade ?? null,
              myLastCommentAt: lastCm,
            }),
            updatedAt: a.updatedAt, groups: a.groups,
            ...(isManager ? { audience: a.audience, audienceNames: a.audience.map(pseudonym) } : {}),
          })
        }
        return { assignments: out }
      }
      if (method === 'POST' && !d) {
        if (!isManager) err(403, 'Недостаточно прав')
        const inp = (body ?? {}) as Partial<DemoAssignment>
        const a: DemoAssignment = {
          id: newId('a'), slug: slugify(inp.title ?? 'zadanie'),
          title: inp.title ?? 'Новое задание', type: inp.type ?? 'general',
          audience: inp.audience ?? [], status: 'draft', due: inp.due ?? null,
          maxPoints: inp.maxPoints ?? null,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
          descriptionMd: inp.descriptionMd ?? '', links: inp.links ?? [],
          groups: inp.groups ?? [PUB], allowResubmit: true, submissions: {},
        }
        sub.assignments.push(a)
        persist()
        return { assignment: assignmentApi(a, sub, u) }
      }
      if (d) {
        const a = requireAssignment(sub, d)
        const mgr = canOnCourse(u, 'assignments.create', sub)
        if (a.type === 'private' && !mgr && !a.audience.includes(u.username)) err(404, 'Задание не найдено')
        if (!mgr && a.status !== 'published') err(404, 'Задание не найдено')
        if (!visibleGroups(a.groups, sub, u, mgr)) err(404, 'Задание не найдено')

        if (e === 'submit') return handleSubmit(method, body, u, sub, a)
        if (e === 'submissions') return handleSubmissions(method, r.slice(5), body, u, sub, a)
        if (e === 'attachments') err(404, 'Вложения в демо недоступны')
        if (method === 'GET' && !e) return { assignment: assignmentApi(a, sub, u) }
        if (method === 'PATCH' && !e) {
          if (!mgr) err(403, 'Недостаточно прав')
          const inp = (body ?? {}) as Partial<DemoAssignment> & { resubmitOverrides?: Record<string, boolean> }
          if (inp.title !== undefined) { a.title = inp.title; a.slug = slugify(inp.title) || a.slug }
          if (inp.descriptionMd !== undefined) a.descriptionMd = inp.descriptionMd
          if (inp.status !== undefined) a.status = inp.status
          if (inp.due !== undefined) a.due = inp.due
          if (inp.maxPoints !== undefined) a.maxPoints = inp.maxPoints
          if (inp.links !== undefined) a.links = inp.links
          if (inp.groups !== undefined) a.groups = inp.groups
          if (inp.audience !== undefined) a.audience = inp.audience
          if (inp.type !== undefined) a.type = inp.type
          if (inp.allowResubmit !== undefined) a.allowResubmit = inp.allowResubmit
          if (inp.resubmitOverrides !== undefined) {
            ;(a as unknown as { resubmitOverrides: Record<string, boolean> }).resubmitOverrides = inp.resubmitOverrides
          }
          a.updatedAt = new Date().toISOString()
          persist()
          return { assignment: assignmentApi(a, sub, u) }
        }
        if (method === 'DELETE' && !e) {
          if (!mgr) err(403, 'Недостаточно прав')
          sub.assignments = sub.assignments.filter(x => x !== a)
          persist()
          return { ok: true }
        }
      }
    }
  }

  // ===== global stream =====
  if (a === 'stream') {
    const u = actor()
    if (method === 'GET') {
      const s = demoState()
      const posts: StreamFeedPost[] = []
      for (const c of s.courses) {
        if (!canSeeCourse(u, c)) continue
        for (const p of c.stream) {
          if (!visibleGroups(p.groups, c, u, canOnCourse(u, 'courses.manage', c))) continue
          const { comments: _c, ...rest } = p
          posts.push({ ...rest, course: c.slug, courseTitle: c.title })
        }
      }
      return posts.sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    }
    if (method === 'POST') {
      const inp = (body ?? {}) as { course?: string, text?: string, groups?: string[] }
      if (!inp.course || !inp.text?.trim()) err(400, 'Укажите курс и текст')
      const c = courseFor(u, inp.course)
      const post: DemoStreamPost = {
        id: newId('post'), author: u.username, text: inp.text,
        html: renderMd(inp.text, { courseSlug: c.slug, materialSlug: 'stream' }).html,
        createdAt: new Date().toISOString(), lastCommentAt: null,
        groups: inp.groups?.length ? inp.groups : [PUB], comments: [],
      }
      c.stream.push(post)
      persist()
      const { comments: _c, ...rest } = post
      return { ...rest, course: c.slug, courseTitle: c.title }
    }
  }

  // ===== global grades =====
  if (a === 'grades' && method === 'GET') {
    const u = actor()
    const s = demoState()
    const sections: GradebookSection[] = s.courses
      .filter(c => canSeeCourse(u, c))
      .map(c => ({ course: { slug: c.slug, title: c.title }, book: buildGradebook(c, u) }))
    // usernames → pseudonyms для строк (сервер делает то же через userStore)
    return sections
  }
  if (a === 'grades' && b === 'export' && method === 'GET') {
    return { format: query.get('format') ?? 'csv', note: 'demo-export' }
  }

  err(404, 'Not found')
}


// ---------- sub-handlers ----------

/** topics/<id>/quizzes[/<qid>[/attempts]] — rest = сегменты после 'quizzes'. */
function handleQuizzes(
  method: string,
  rest: string[],
  body: unknown,
  u: UserPublic,
  c: DemoCourse,
  m: DemoMaterial,
): unknown {
  const isManager = canOnCourse(u, 'materials.edit', c)
  const [qid, tail] = rest

  if (!qid) {
    if (method === 'GET') {
      return {
        quizzes: m.quizzes.map((q) => {
          const totalPoints = q.questions.reduce((s, x) => s + x.points, 0)
          const base = {
            id: q.id, title: q.title,
            questionCount: q.questions.length, totalPoints, updatedAt: q.updatedAt,
          }
          if (isManager) return base
          const mine = q.attempts[u.username] ?? []
          return { ...base, myAttempts: mine.length, myBestScore: mine.length ? Math.max(...mine.map(x => x.score)) : null }
        }),
      }
    }
    if (method === 'POST') {
      if (!isManager) err(403, 'Недостаточно прав')
      const inp = (body ?? {}) as { title?: string, showAnswers?: boolean, questions?: QuizQuestion[] }
      if (!inp.title?.trim()) err(400, 'Укажите название проверки')
      const q = {
        id: newId('quiz'), title: inp.title.trim(),
        showAnswers: inp.showAnswers ?? true,
        questions: inp.questions ?? [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        attempts: {} as Record<string, QuizAttempt[]>,
      }
      m.quizzes.push(q)
      persist()
      return { quiz: q }
    }
    err(404, 'Not found')
  }

  const q = quizBy(m, qid!)

  if (tail === 'attempts') {
    if (method === 'GET') {
      if (isManager) {
        return {
          attempts: Object.entries(q.attempts)
            .filter(([, list]) => list.length > 0)
            .map(([username, attempts]) => ({ username, attempts })),
        }
      }
      const mine = q.attempts[u.username] ?? []
      return { attempts: mine.length ? [{ username: u.username, attempts: mine }] : [] }
    }
    if (method === 'POST') {
      if (isManager) err(403, 'Проверяющим попытки не нужны')
      const inp = (body ?? {}) as { answers?: Record<string, unknown> }
      const { attempt, results } = gradeQuiz(q, inp.answers ?? {})
      attempt.results = results
      const list = (q.attempts[u.username] ??= [])
      list.push(attempt)
      persist()
      return { attempt, results }
    }
    err(404, 'Not found')
  }

  if (method === 'GET') {
    const quiz: Quiz = {
      ...q,
      questions: q.questions.map(qu => ({
        ...qu,
        promptHtml: qu.prompt
          ? renderMd(qu.prompt, { courseSlug: c.slug, materialSlug: m.slug }).html
          : undefined,
      })),
    }
    return { quiz }
  }
  if (method === 'PATCH') {
    if (!isManager) err(403, 'Недостаточно прав')
    const inp = (body ?? {}) as Partial<Quiz>
    if (inp.title !== undefined) q.title = inp.title
    if (inp.showAnswers !== undefined) q.showAnswers = inp.showAnswers
    if (inp.questions !== undefined) q.questions = inp.questions
    q.updatedAt = new Date().toISOString()
    persist()
    return { quiz: q }
  }
  if (method === 'DELETE') {
    if (!isManager) err(403, 'Недостаточно прав')
    m.quizzes = m.quizzes.filter(x => x !== q)
    persist()
    return { ok: true }
  }
  err(404, 'Not found')
}

/** assignments/<aid>/submit — GET своя сдача, POST отправить работу. */
function handleSubmit(method: string, body: unknown, u: UserPublic, c: DemoCourse, a: DemoAssignment): unknown {
  if (!canOnCourse(u, 'submissions.create', c) && !canOnCourse(u, 'submissions.view.own', c)) {
    err(403, 'Недостаточно прав')
  }
  const own = a.submissions[u.username]
  if (method === 'GET') return { submission: own ? submissionApi(own) : null }
  if (method === 'POST') {
    const inp = (body ?? {}) as { answer?: string }
    const now = new Date().toISOString()
    const prev = own
    // returned → можно пересдать только если canResubmit
    if (prev?.status === 'returned') {
      const mgr = canOnCourse(u, 'assignments.create', c)
      const overrides = (a as unknown as { resubmitOverrides?: Record<string, boolean> }).resubmitOverrides ?? {}
      const allowed = overrides[u.username] ?? a.allowResubmit
      if (!mgr && !allowed) err(403, 'Пересдача не разрешена')
    }
    const sub = {
      username: u.username,
      status: 'submitted' as const,
      grade: null,
      feedback: '',
      answer: inp.answer ?? '',
      html: '',
      submittedAt: now,
      updatedAt: now,
      attachments: [] as string[],
      comments: [] as SubmissionComment[],
    }
    a.submissions[u.username] = sub
    persist()
    return submissionApi(sub)
  }
  err(404, 'Not found')
}

/**
 * assignments/<aid>/submissions[/<username>[/comments|/resubmit|/history]]
 * rest = сегменты после 'submissions': [username?, action?, ...]
 */
function handleSubmissions(
  method: string,
  rest: string[],
  body: unknown,
  u: UserPublic,
  c: DemoCourse,
  a: DemoAssignment,
): unknown {
  const mgr = canOnCourse(u, 'submissions.view.all', c)
  const [uname, action] = rest

  if (!uname) {
    // GET /submissions — все сдачи (только проверяющему)
    if (method === 'GET') {
      if (!mgr) err(403, 'Недостаточно прав')
      const submissions = Object.values(a.submissions).map(submissionApi)
      const names = Object.fromEntries(Object.keys(a.submissions).map(x => [x, pseudonym(x)]))
      return { submissions, names }
    }
    err(404, 'Not found')
  }

  const sub = a.submissions[uname]
  const isOwner = uname === u.username
  if (!sub) err(404, 'Сдача не найдена')
  if (!mgr && !isOwner) err(403, 'Недостаточно прав')
  if (!mgr && !canOnCourse(u, 'submissions.view.own', c)) err(403, 'Недостаточно прав')

  // comments
  if (action === 'comments') {
    if (method === 'GET') return sub.comments
    if (method === 'POST') {
      const inp = (body ?? {}) as { text?: string }
      if (!inp.text?.trim()) err(400, 'Пустой комментарий')
      const cm: SubmissionComment = {
        id: newId('sc'), author: u.username, text: inp.text,
        html: renderMd(inp.text, { courseSlug: c.slug, materialSlug: a.slug }).html,
        createdAt: new Date().toISOString(),
      }
      sub.comments.push(cm)
      persist()
      return cm
    }
    err(404, 'Not found')
  }

  // resubmit
  if (action === 'resubmit' && method === 'PATCH') {
    if (!isOwner) err(403, 'Только свою работу можно пересдать')
    if (sub.status !== 'returned') err(400, 'Работа ещё не возвращена')
    const overrides = (a as unknown as { resubmitOverrides?: Record<string, boolean> }).resubmitOverrides ?? {}
    const allowed = overrides[u.username] ?? a.allowResubmit
    if (!allowed && !mgr) err(403, 'Пересдача не разрешена')
    const inp = (body ?? {}) as { answer?: string }
    sub.answer = inp.answer ?? sub.answer
    sub.html = ''
    sub.status = 'submitted'
    sub.grade = null
    sub.feedback = ''
    sub.updatedAt = new Date().toISOString()
    persist()
    return submissionApi(sub)
  }

  // history версий — в демо не храним
  if (action === 'history') {
    if (method === 'GET') return { versions: [] as SubmissionVersion[] }
  }

  // attachments — файлов нет
  if (action === 'attachments') err(404, 'Вложения в демо недоступны')

  if (method === 'GET') {
    return { submission: submissionApi(sub), history: [] as SubmissionVersion[] }
  }

  err(404, 'Not found')
}
