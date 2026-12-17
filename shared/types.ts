// Общие типы (используются сервером и фронтом)

/**
 * Роль = именованный набор пермишенов (specs/08-roles-permissions.md).
 * Базовые роли системные, но их наборы прав редактирует админ; собственные
 * роли создаются администратором платформы.
 */
export type Role = 'admin' | 'teacher' | 'student' | (string & {})

export interface UserPublic {
  username: string
  pseudonym: string
  role: Role
  createdAt: string
}

/**
 * Область действия ресурсных пермишенов роли:
 *  - owner  — «свои» объекты (как учитель: course.teacher === username)
 *  - member — зачисленные объекты (как ученик: username в roster)
 *  - none   — только платформенные (контекстные пермишены недоступны)
 */
export type RoleScope = 'none' | 'owner' | 'member'

export interface RoleDef {
  /** Код роли (slug), он же значение user.role. */
  name: Role
  /** Человекочитаемое название. */
  title: string
  scope: RoleScope
  /** Коды пермишенов из каталога (shared/permissions-catalog.ts). */
  permissions: string[]
  /** Системная роль: набор прав правится, но саму роль удалить нельзя. */
  builtin: boolean
}

/**
 * Техническая группа «для всех»: автоматически назначается новым
 * материалам/заданиям/постам, удалить нельзя — фактически «общий доступ».
 */
export const PUBLIC_GROUP = 'public'

/**
 * Группа учащихся внутри курса. Ученик может состоять в нескольких
 * группах; контент с groups=[public] виден всем.
 */
export interface CourseGroup {
  id: string
  title: string
  /** username'ы участников (подмножество roster курса). */
  members: string[]
  createdAt: string
}

/** Шкала оценивания курса (настраивается учителем, specs/05). */
export type GradingScale =
  | { type: 'grade5' }
  | { type: 'points', max: number }
  | { type: 'passfail' }

/** Курс = «класс + предмет» одним понятием (specs/02). Один курс = один учитель (MVP). */
export interface Course {
  slug: string
  title: string
  description: string
  teacher: string
  gradingScale: GradingScale
  createdAt: string
  /** Файл обложки в каталоге курса (cover.<ext>), если задан. */
  cover?: string
  /** username'ы зачисленных учеников */
  students: string[]
}

/** Краткое представление для списков. */
export interface CourseSummary {
  slug: string
  title: string
  teacher: string
  studentCount: number
  /** Файл обложки, если задан (cover.<ext>). */
  cover?: string
}

// --- Материалы (шаг 3, specs/04-plugins.md) ---

/** Пункт оглавления материала. */
export interface TocItem {
  /** anchor id (совпадает с id заголовка в html). */
  id: string
  text: string
  /** 2 = «##», 3 = «###». */
  level: number
}

/** Материал в списке курса. */
export interface MaterialSummary {
  /** Иммутабельный id = имя директории (используется в URL). */
  id: string
  slug: string
  title: string
  type: string
  updatedAt: string
  /** Группы видимости; содержит PUBLIC_GROUP = всем. Пусто = «без группы» (ученикам скрыто). */
  groups: string[]
}

/**
 * Материал целиком. `payload` — данные плагина типа (для doc:
 * DocPayload). `html`/`toc` — отрендеренный и санитизированный контент.
 */
export interface Material {
  /** Иммутабельный id = имя директории (slug меняется при переименовании). */
  id: string
  slug: string
  title: string
  type: string
  createdAt: string
  updatedAt: string
  payload: unknown
  html: string
  toc: TocItem[]
  /** Группы видимости (нормализовано: legacy без поля = [public]). */
  groups: string[]
}

/** Внешняя ссылка-блок (тема/задание): отображается отдельным списком. */
export interface ExternalLink {
  title: string
  url: string
}

/** Тип вопроса квиза (specs/13-quizzes.md). */
export type QuizQuestionType = 'single' | 'multi' | 'truefalse' | 'fill' | 'order' | 'text'

/** Вариант ответа вопроса single/multi/truefalse. */
export interface QuizOption {
  id: string
  text: string
}

/** Пропуск в fill-вопросе: принимается любой из answers (case-insensitive). */
export interface QuizBlank {
  answers: string[]
}

export interface QuizQuestion {
  id: string
  type: QuizQuestionType
  /** Текст вопроса (markdown). Для fill содержит {{n}} — плейсхолдеры пропусков. */
  prompt: string
  points: number
  /** single/multi/truefalse: варианты. */
  options?: QuizOption[]
  /** single/truefalse: id верного варианта; multi: id всех верных. */
  correct?: string | string[]
  /** fill: пропуски по порядку {{1}}, {{2}}… */
  blanks?: QuizBlank[]
  /** order: элементы для сортировки. */
  items?: QuizOption[]
  /** order: id элементов в правильном порядке. */
  correctOrder?: string[]
  /** text: принимаемые ответы (сравнение без регистра и лишних пробелов). */
  accepted?: string[]
  /** text: показать принимаемый ответ, если ученик ответил неправильно. */
  revealOnWrong?: boolean
  /** Отрендеренный html prompt — заполняется сервером в getQuiz, в yaml не хранится. */
  promptHtml?: string
}

/** Квиз «Закрепление материала» — файл materials/<id>/quizzes/<qid>.yml. */
export interface Quiz {
  id: string
  title: string
  /** Показывать правильные ответы после сабмита. */
  showAnswers: boolean
  questions: QuizQuestion[]
  createdAt: string
  updatedAt: string
}

/** Сводка квиза в блоке «Закрепление» темы. */
export interface QuizSummary {
  id: string
  title: string
  questionCount: number
  totalPoints: number
  updatedAt: string
  /** Для ученика: число попыток и лучший балл. */
  myAttempts?: number
  myBestScore?: number | null
}

/** Одна попытка прохождения квиза. */
export interface QuizAttempt {
  submittedAt: string
  /** Ответы: questionId → optionId | optionId[] | string | string[]. */
  answers: Record<string, unknown>
  score: number
  total: number
  /** По-вопросный результат (верно/нет, баллы) — для разбора после сабмита. */
  results?: Record<string, { correct: boolean, score: number, answer?: string }>
}

/** Полная запись попыток ученика по квизу. */
export interface QuizAnswersFile {
  username: string
  attempts: QuizAttempt[]
}

/** Payload плагина doc: markdown + вложения + внешние ссылки. */
export interface DocPayload {
  content: string
  attachments: string[]
  links: ExternalLink[]
}

/** Статистика переходов по одной ссылке (для учителя). */
export interface LinkStat {
  url: string
  users: { username: string, pseudonym: string, count: number, lastAt: string }[]
}

// --- Домашние задания (шаг 4, specs/02-data-model.md) ---

/** Тип задания: общее — всему курсу, частное — выбранным ученикам (audience). */
export type AssignmentType = 'general' | 'private'

/** Статус жизненного цикла задания. «Выдано/Не выдано» — для UI. */
export type AssignmentStatus = 'draft' | 'published'

/** Краткое представление задания в списке курса. */
export interface AssignmentSummary {
  /** Иммутабельный id = имя директории (используется в URL). */
  id: string
  slug: string
  title: string
  type: AssignmentType
  status: AssignmentStatus
  /** ISO-дата дедлайна или null. */
  due: string | null
  submissionCount: number
  /** Свой статус сдачи для ученика: none|submitted|returned. */
  myStatus?: 'none' | 'submitted' | 'returned'
  /** Оценка своей сдачи (для индикации в списке). */
  myGrade?: number | null
  /** Время последнего комментария в своём треде сдачи (ISO). */
  myLastCommentAt?: string | null
  updatedAt: string
  /** Группы видимости; пусто = «без группы» (ученикам скрыто). */
  groups: string[]
  /** Audience частного задания (usernames). Заполняется только менеджерам — ученикам не отдаём. */
  audience?: string[]
  /** Те же audience псевдонимами — заполняет API для отображения. */
  audienceNames?: string[]
}

/** Задание целиком: метаданные + отрендеренное описание. */
export interface Assignment {
  /** Иммутабельный id = имя директории. */
  id: string
  slug: string
  title: string
  type: AssignmentType
  /** username'ы для частного задания; для general — пусто. */
  audience: string[]
  status: AssignmentStatus
  due: string | null
  maxPoints: number | null
  createdAt: string
  updatedAt: string
  /** markdown-описание. */
  description: string
  /** санитизированный HTML описания. */
  html: string
  /** Пересдача разрешена по умолчанию для всех (default true). */
  allowResubmit: boolean
  /** Индивидуальные переопределения пересдачи — только для проверяющих. */
  resubmitOverrides: Record<string, boolean>
  /** Эффективное правило для текущего пользователя. */
  canResubmit: boolean
  /** Блок внешних ссылок (источники, материалы). */
  links: ExternalLink[]
  /** Группы видимости; пусто = «без группы» (ученикам скрыто). */
  groups: string[]
  /** Имена вложений задания (файлы в assignments/<id>/attachments). */
  attachments?: string[]
}

/** Сдача ученика. */
export interface Submission {
  username: string
  /** submitted — сдано, ждёт проверки; returned — проверено/возвращено. */
  status: 'submitted' | 'returned'
  grade: number | null
  feedback: string
  answer: string
  /** санитизированный HTML ответа (рендерится из markdown при чтении). */
  html: string
  submittedAt: string | null
  updatedAt: string | null
  /** Имена файлов-вложений сдачи (submissions/<user>/attachments/). */
  attachments?: string[]
}

/** Пост в общей ленте курса (courses/<slug>/stream/<pid>.yml). */
export interface StreamPost {
  id: string
  /** username автора (ученик или учитель) */
  author: string
  /** markdown-исходник */
  text: string
  /** санитизированный html, отрендеренный при записи */
  html: string
  createdAt: string
  /** Время последнего комментария (для индикации непрочитанных). */
  lastCommentAt?: string | null
  /** Группы видимости поста; пусто = «без группы». */
  groups: string[]
}

/** Комментарий к посту ленты (courses/<slug>/stream/<pid>/comments/<cid>.yml). */
export interface StreamComment {
  id: string
  /** username автора (ученик или учитель) */
  author: string
  /** markdown-исходник */
  text: string
  /** санитизированный html, отрендеренный при записи */
  html: string
  createdAt: string
}

/** Пост ленты с привязкой к курсу (глобальная лента /stream). */
export interface StreamFeedPost extends StreamPost {
  /** slug курса-владельца. */
  course: string
  courseTitle: string
}

/** Журнал оценок одного курса в глобальной сводке /grades. */
export interface GradebookSection {
  course: { slug: string, title: string }
  book: Gradebook
}

/** Ячейка журнала: сдача ученика по одному заданию. */
export interface GradebookCell {
  /** slug задания — для ссылки на страницу задания. */
  assignmentSlug: string
  /** id задания (директория). */
  assignmentId: string
  status: 'none' | 'submitted' | 'returned'
  grade: number | null
  maxPoints: number | null
  submittedAt: string | null
  updatedAt: string | null
}

/** Строка журнала — один ученик. */
export interface GradebookRow {
  student: string
  /** Псевдоним ученика (имя для отображения). */
  name?: string
  /** true — строка принадлежит текущему пользователю (подсветка). */
  mine?: boolean
  cells: GradebookCell[]
}

/** Журнал оценок курса. */
export interface Gradebook {
  /** Колонки = опубликованные задания (порядок как в журнале). */
  assignments: { slug: string, id: string, title: string, due: string | null }[]
  rows: GradebookRow[]
  /** true — учитель видит всех; false — ученик видит только свою строку. */
  canSeeAll: boolean
}

/** Комментарий в треде сдачи (submissions/<user>/comments/<cid>.yml). */
export interface SubmissionComment {
  id: string
  /** username автора (ученик или учитель) */
  author: string
  /** markdown-исходник */
  text: string
  /** санитизированный html, отрендеренный при записи */
  html: string
  createdAt: string
}

/** Ответ GET /api/courses/:slug — шапка раздела курса (без списков и ростера). */
export interface CoursePageData {
  course: Course
  canManage: boolean
  canMaterials: boolean
  canAssignments: boolean
  canViewRoster: boolean
  canViewAttendance: boolean
  canManageAttendance: boolean
  canViewSchedule: boolean
  canManageSchedule: boolean
}

// --- Посещаемость ---

/** Отметка о присутствии на занятии в журнале курса. */
export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused'

export interface AttendanceMark {
  status: AttendanceStatus
  /** Свободная пометка учителя («болел», «опоздал на 20 мин»). */
  note?: string
}

/**
 * Запись журнала посещаемости: одно занятие/встреча.
 * Гибкая структура: обязательны только date и id; title/comment/marks —
 * опциональны, marks — разреженная карта username → отметка.
 */
export interface AttendanceEntry {
  /** Иммутабельный id = имя yml-файла. */
  id: string
  /** Дата занятия ГГГГ-ММ-ДД. */
  date: string
  /** Необязательная подпись («пара 2», «контрольная»). */
  title?: string
  comment?: string
  /** Отметки по ученикам; отсутствие ключа = не отмечен. */
  marks: Record<string, AttendanceMark>
  /** username учителя, завёдшего запись. */
  author: string
  createdAt: string
  updatedAt: string
}

// --- Расписание курса (specs/07, срез «вкладка курса») ---

/** Повторяемость слота расписания. */
export type ScheduleRepeat = 'once' | 'daily' | 'weekly'

/**
 * Слот расписания курса. Слот либо общий (groups=[public]),
 * либо групповой (groups=[<gid>, …]). Поля повторения зависят
 * от repeat: weekly → weekday, once → date.
 */
export interface ScheduleSlot {
  /** Иммутабельный id слота. */
  id: string
  /** По умолчанию weekly (legacy-слоты без поля). */
  repeat: ScheduleRepeat
  /** weekly: день недели 1 = пн … 7 = вс. */
  weekday?: number
  /** once: конкретная дата ГГГГ-ММ-ДД. */
  date?: string
  /** Время начала 'HH:MM' (локальное время сервера, без таймзоны). */
  time: string
  durationMin: number
  /** Группы видимости; [public] = все, [] = «без группы» (ученикам скрыто). */
  groups: string[]
  /** Цвет чипа в календаре (ключ палитры); без значения — нейтральный. */
  color?: string
  /** Необязательная подпись («ОГЭ-тренажёр», «консультация»). */
  note?: string
}

/** Недельное расписание курса — файл courses/<slug>/schedule.yml. */
export interface CourseSchedule {
  slots: ScheduleSlot[]
}

/** Пассивная активность пользователя на платформе (activity/users/<u>.yml). */
export interface UserActivity {
  lastSeenAt: string
  /** Даты с активностью ГГГГ-ММ-ДД. */
  days: string[]
}

/** Событие уведомления (SSE /notify). Эфемерное — без истории. */
export interface NotifyPayload {
  type:
    | 'assignment.published'
    | 'assignment.unpublished'
    | 'material.created'
    | 'material.updated'
    | 'submission.created'
    | 'submission.graded'
    | 'comment.created'
    | 'stream.posted'
    | 'stream.comment.created'
    | 'roster.changed'
    | 'roster.enrolled'
  /** slug курса — для ссылки и контекста */
  course: string
  title: string
  /** Куда вести по клику на уведомление */
  url: string
  /** псевдоним автора действия */
  actor?: string
  /** короткая деталь (например, оценка) */
  detail?: string
  /** username владельца сдачи — для comment.created (тред per-submission) */
  username?: string
  /** true — только live-обновление данных, без тоста */
  silent?: boolean
  at: string
}

/** Одна версия сдачи в истории пересдач (submissions/<user>/history/). */
export interface SubmissionVersion {
  /** Имя файла версии в history/ (без расширения) — для ссылок на вложения. */
  file: string
  submittedAt: string
  grade: number | null
  feedback: string
  answer: string
  /** санитизированный HTML ответа версии. */
  html: string
  /** Имена файлов-вложений этой версии (history/<file>/attachments/). */
  attachments: string[]
}
