import type { H3Event } from 'h3'
import type { UserPublic } from '#shared/types'
import { PERMISSION_CATALOG } from '#shared/permissions-catalog'
import { normalizeExternalUrl, isHttpUrl } from '#shared/url'
import { z } from 'zod'
import { httpError } from './errors'
import { readSessionUser } from './sessions'

/** Схемы входных данных (zod) + авторизационные хелперы роутов. */

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{2,31}$/, 'Логин: строчные латинские буквы, цифры, дефис; 3–32 символа')

export const pseudonymSchema = z
  .string()
  .trim()
  .min(2, 'Псевдоним: минимум 2 символа')
  .max(40, 'Псевдоним: максимум 40 символов')
  // без управляющих символов и переносов строк
  .refine(
    v => !Array.from(v).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127),
    'Недопустимые символы в псевдониме',
  )

export const passwordSchema = z
  .string()
  .min(8, 'Пароль: минимум 8 символов')
  .max(128, 'Пароль: максимум 128 символов')

export const roleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9-]{1,31}$/, 'Код роли: строчные латинские буквы, цифры, дефис; 2–32 символа')

export const roleScopeSchema = z.enum(['none', 'owner', 'member'])

export const saveRoleBodySchema = z.object({
  title: z.string().trim().min(2).max(40),
  scope: roleScopeSchema,
  permissions: z.array(z.string()).max(PERMISSION_CATALOG.length),
})

export const roleNameParamSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9-]{1,31}$/)

export const setupBodySchema = z.object({
  setupSecret: z.string().min(1).max(256),
  username: usernameSchema,
  pseudonym: pseudonymSchema,
  password: passwordSchema,
})

export const loginBodySchema = z.object({
  username: usernameSchema,
  password: z.string().min(1, 'Введите пароль').max(128),
})

export const createUserBodySchema = z.object({
  username: usernameSchema,
  pseudonym: pseudonymSchema,
  role: roleSchema,
  password: passwordSchema.optional(),
})

export const resetPasswordBodySchema = z.object({
  password: passwordSchema.optional(),
})

// --- Курсы (шаг 2) ---

export const courseSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Slug курса: строчные латинские буквы, цифры, дефис; 2–64 символа')

export const gradingScaleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('grade5') }),
  z.object({ type: z.literal('points'), max: z.number().int().min(1).max(1000).default(100) }),
  z.object({ type: z.literal('passfail') }),
])

export const createCourseBodySchema = z.object({
  title: z.string().trim().min(3, 'Название: минимум 3 символа').max(120),
  description: z.string().trim().max(2000).optional(),
  slug: courseSlugSchema.optional(),
  gradingScale: gradingScaleSchema.optional(),
})

export const updateCourseBodySchema = z.object({
  title: z.string().trim().min(3, 'Название: минимум 3 символа').max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  gradingScale: gradingScaleSchema.optional(),
})

export const rosterBodySchema = z.object({
  username: usernameSchema,
  action: z.enum(['add', 'remove']),
})

// --- Материалы (шаг 3, specs/04-plugins.md) ---

/** Лимит на текст материала: ~100 страниц markdown. */
const MAX_MD_CHARS = 200_000

/**
 * Ссылка на сущность в URL-параметре [id]: иммутабельный id (base64url,
 * регистр значим) или legacy-slug (строчные). resolveEntityDir различает.
 */
export const materialSlugSchema = z
  .string()
  .trim()
  .min(1, 'Пустая ссылка на сущность')
  .max(80, 'Слишком длинная ссылка на сущность')
  .regex(/^[A-Za-z0-9_-]+$/, 'Некорректная ссылка на сущность')

export const materialTypeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9-]{0,31}$/, 'Некорректный тип материала')

/** Внешняя ссылка-блок (только http/https). */
export const externalLinkSchema = z.object({
  title: z.string().trim().min(1, 'Название ссылки: минимум 1 символ').max(120),
  url: z.string().trim().max(2000)
    .transform(normalizeExternalUrl)
    .refine(u => {
      try { new URL(u); return true } catch { return false }
    }, 'Некорректный URL')
    .refine(isHttpUrl, 'Ссылка должна начинаться с http:// или https://'),
})
export const externalLinksSchema = z.array(externalLinkSchema).max(50, 'Слишком много ссылок')

/** Список групп видимости контента (id групп курса + 'public'). */
export const groupsFieldSchema = z.array(z.string().min(1).max(64)).max(50).optional()

// --- Проверки «Закрепление материала» (specs/13-quizzes.md) ---

export const quizIdParamSchema = z.string().regex(/^[\w-]{1,64}$/, 'Некорректный id проверки')

const quizOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1, 'Пустой вариант ответа').max(500),
})

export const quizQuestionSchema = z.object({
  id: quizIdParamSchema,
  type: z.enum(['single', 'multi', 'truefalse', 'fill', 'order', 'text']),
  prompt: z.string().trim().min(1, 'Пустой вопрос').max(4000),
  points: z.number().positive('Баллы должны быть > 0').max(1000),
  options: z.array(quizOptionSchema).max(20).optional(),
  correct: z.union([z.string().max(64), z.array(z.string().max(64)).max(20)]).optional(),
  blanks: z.array(z.object({ answers: z.array(z.string().trim().min(1).max(200)).min(1).max(10) })).max(20).optional(),
  items: z.array(quizOptionSchema).max(30).optional(),
  correctOrder: z.array(z.string().max(64)).max(30).optional(),
  accepted: z.array(z.string().trim().min(1).max(2000)).max(20).optional(),
  revealOnWrong: z.boolean().optional(),
})

export const quizBodySchema = z.object({
  title: z.string().trim().min(1, 'Название проверки: минимум 1 символ').max(120),
  showAnswers: z.boolean().optional(),
  questions: z.array(quizQuestionSchema).min(1, 'Добавьте хотя бы один вопрос').max(50),
})

export const updateQuizBodySchema = quizBodySchema.partial()

/** Ответы на попытку: questionId → optionId | optionId[] | string | string[]. */
export const quizAnswersBodySchema = z.object({
  answers: z.record(z.string(), z.unknown()),
})

export const createMaterialBodySchema = z.object({
  title: z.string().trim().min(3, 'Название: минимум 3 символа').max(120),
  type: materialTypeSchema.default('doc'),
  content: z.string().max(MAX_MD_CHARS, 'Текст материала слишком длинный').default(''),
  links: externalLinksSchema.optional(),
  groups: groupsFieldSchema,
})

export const updateMaterialBodySchema = z.object({
  title: z.string().trim().min(3, 'Название: минимум 3 символа').max(120).optional(),
  content: z.string().max(MAX_MD_CHARS, 'Текст материала слишком длинный').optional(),
  links: externalLinksSchema.optional(),
  groups: groupsFieldSchema,
})

export const renderMarkdownBodySchema = z.object({
  course: courseSlugSchema,
  material: materialSlugSchema.optional(),
  content: z.string().max(MAX_MD_CHARS, 'Текст слишком длинный'),
})

/** Имя файла вложения (URL-параметр; строгую проверку делает адаптер). */
export const attachmentNameSchema = z
  .string()
  .trim()
  .regex(/^[^\\/%?#]{1,80}$/, 'Некорректное имя файла')

/** То же для URL-параметров: ZodError → 400, а не 500. */
export function parseParam<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value)
  if (!result.success) {
    httpError(400, result.error.issues[0]?.message ?? 'Некорректный параметр')
  }
  return result.data
}

/** Разобрать и провалидировать JSON-тело запроса. */
export async function parseJson<S extends z.ZodTypeAny>(
  event: H3Event,
  schema: S,
): Promise<z.infer<S>> {
  const result = schema.safeParse(await readBody(event))
  if (!result.success) {
    httpError(400, result.error.issues[0]?.message ?? 'Некорректные данные')
  }
  return result.data
}

export async function requireUser(event: H3Event): Promise<UserPublic> {
  const user = await readSessionUser(event)
  if (!user) httpError(401, 'Требуется вход')
  return user
}

export async function requireRole(event: H3Event, ...roles: string[]): Promise<UserPublic> {
  const user = await requireUser(event)
  if (!roles.includes(user.role)) httpError(403, 'Недостаточно прав')
  return user
}

// --- Задания (шаг 4) ---

export const assignmentSlugSchema = materialSlugSchema

export const assignmentTypeSchema = z.enum(['general', 'private'])

export const assignmentStatusSchema = z.enum(['draft', 'published'])

export const createAssignmentBodySchema = z.object({
  title: z.string().trim().min(3, 'Название: минимум 3 символа').max(120),
  type: assignmentTypeSchema.default('general'),
  audience: z.array(usernameSchema).max(200).default([]),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата: ГГГГ-ММ-ДД').nullable().optional(),
  maxPoints: z.number().int().min(1).max(1000).nullable().optional(),
  description: z.string().max(MAX_MD_CHARS, 'Описание слишком длинное').default(''),
  allowResubmit: z.boolean().optional(),
  links: externalLinksSchema.optional(),
  groups: groupsFieldSchema,
})

export const updateAssignmentBodySchema = createAssignmentBodySchema
  .partial()
  .extend({ status: assignmentStatusSchema.optional() })

/** Комментарий в треде сдачи. */
export const commentBodySchema = z.object({
  text: z.string().trim().min(1, 'Пустой комментарий').max(8000, 'Комментарий слишком длинный'),
})

/** Пост ленты: текст + опциональные целевые группы. */
export const streamPostBodySchema = commentBodySchema.extend({
  groups: groupsFieldSchema,
})

/** Группа учащихся: название + состав (username'ы). */
export const groupBodySchema = z.object({
  title: z.string().trim().min(1, 'Название группы').max(120),
  members: z.array(usernameSchema).max(500).optional(),
})
export const updateGroupBodySchema = z.object({
  title: z.string().trim().min(1, 'Название группы').max(120).optional(),
  members: z.array(usernameSchema).max(500).optional(),
})

export const submitAssignmentBodySchema = z.object({
  answer: z.string().min(1, 'Ответ пустой').max(MAX_MD_CHARS, 'Ответ слишком длинный'),
})

/** Переопределение пересдачи для конкретного ученика; null — сброс к общему правилу. */
export const resubmitOverrideBodySchema = z.object({
  allowed: z.boolean().nullable(),
})

export const gradeSubmissionBodySchema = z.object({
  grade: z.number().min(0).max(1000).nullable(),
  feedback: z.string().max(4000).default(''),
})

// --- Журнал посещаемости (courses/<slug>/attendance/) ---

export const attendanceDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата: ГГГГ-ММ-ДД')

export const attendanceStatusSchema = z.enum(['present', 'late', 'absent', 'excused'])

export const attendanceMarkSchema = z.object({
  status: attendanceStatusSchema,
  note: z.string().trim().max(300).optional(),
})

export const createAttendanceBodySchema = z.object({
  date: attendanceDateSchema,
  title: z.string().trim().max(200).optional(),
  comment: z.string().trim().max(2000).optional(),
})

export const updateAttendanceBodySchema = z.object({
  date: attendanceDateSchema.optional(),
  title: z.string().trim().max(200).nullable().optional(),
  comment: z.string().trim().max(2000).nullable().optional(),
  // карта username → отметка; ключи валидируются по usernameSchema
  marks: z.record(usernameSchema, attendanceMarkSchema).optional(),
})

// --- Недельное расписание курса (courses/<slug>/schedule.yml, specs/07) ---

export const scheduleRepeatSchema = z.enum(['once', 'daily', 'weekly'])

export const scheduleSlotSchema = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/).optional(),
  repeat: scheduleRepeatSchema.optional(),
  weekday: z.number().int().min(1).max(7).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата: ГГГГ-ММ-ДД').optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Время: формат ЧЧ:ММ'),
  durationMin: z.number().int().min(5, 'Длительность: минимум 5 минут').max(600, 'Длительность: максимум 600 минут'),
  groups: groupsFieldSchema,
  color: z.string().regex(/^[a-z]{3,12}$/).optional(),
  note: z.string().trim().max(200).optional(),
})

export const updateScheduleBodySchema = z.object({
  slots: z.array(scheduleSlotSchema).max(100, 'Слишком много слотов'),
})
