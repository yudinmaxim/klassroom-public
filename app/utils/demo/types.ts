/**
 * Внутренние структуры демо-состояния. Форма ответов API собирается
 * в api.ts — здесь хранение, максимально близкое к content/-модели.
 */
import type {
  AttendanceEntry,
  Assignment,
  CourseGroup,
  CourseSchedule,
  ExternalLink,
  Material,
  Quiz,
  StreamComment,
  StreamPost,
  Submission,
  SubmissionComment,
  UserPublic,
} from '#shared/types'

export interface DemoUser extends UserPublic {
  /** В демо пароль не проверяется — поле для совместимости формы. */
  password?: string
}

export interface DemoMaterial extends Omit<Material, 'html' | 'toc' | 'payload'> {
  /** markdown-исходник doc-материала. */
  content: string
  attachments: string[]
  links: ExternalLink[]
  quizzes: (Quiz & { attempts: Record<string, import('#shared/types').QuizAttempt[]> })[]
}

export interface DemoAssignment extends Omit<Assignment, 'html'> {
  /** markdown-описание (исходник). */
  descriptionMd: string
  submissions: Record<string, Submission & { comments: SubmissionComment[] }>
}

export interface DemoStreamPost extends StreamPost {
  comments: StreamComment[]
}

export interface DemoCourse {
  slug: string
  title: string
  description: string
  teacher: string
  gradingScale: import('#shared/types').GradingScale
  createdAt: string
  students: string[]
  materials: DemoMaterial[]
  assignments: DemoAssignment[]
  stream: DemoStreamPost[]
  attendance: AttendanceEntry[]
  groups: CourseGroup[]
  schedule: CourseSchedule
}

export interface DemoActivity {
  lastSeenAt: string
  days: string[]
}

export interface DemoState {
  /** username текущей сессии или null. */
  session: string | null
  users: DemoUser[]
  courses: DemoCourse[]
  activity: Record<string, DemoActivity>
}
