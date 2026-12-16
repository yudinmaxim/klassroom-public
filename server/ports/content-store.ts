import type { Assignment, AssignmentSummary, AttendanceEntry, AttendanceMark, Course, CourseGroup, CourseSchedule, CourseSummary, ExternalLink, Gradebook, GradebookSection, GradingScale, LinkStat, Material, MaterialSummary, Quiz, QuizAttempt, QuizSummary, ScheduleRepeat, StreamComment, StreamFeedPost, StreamPost, Submission, SubmissionComment, SubmissionVersion, UserPublic } from '#shared/types'

/**
 * Порт хранилища учебного контента (specs/01-architecture.md) — первый срез:
 * курсы, состав (roster), шкала оценивания. Права доступа — часть домена
 * (адаптер проверяет их по actor), поэтому роуты не дублируют проверки.
 *
 * Методы формулируются в терминах домена: «учитель создал курс», «учитель
 * зачислил ученика». Актор передаётся явно — он же автор записи в git-журнале.
 */
export interface ContentStore {
  /** Курсы, доступные actor: админ — все, учитель — свои, ученик — зачисленные. */
  listCourses(actor: UserPublic): Promise<CourseSummary[]>

  /** Курс целиком или null, если он не существует или недоступен actor. */
  getCourse(actor: UserPublic, slug: string): Promise<Course | null>

  /** Создать курс (только admin/teacher). */
  createCourse(
    actor: UserPublic,
    input: { title: string, description?: string, slug?: string, gradingScale?: GradingScale },
  ): Promise<Course>

  /** Обновить настройки курса (владелец или admin). */
  updateCourse(
    actor: UserPublic,
    slug: string,
    patch: { title?: string, description?: string, gradingScale?: GradingScale },
  ): Promise<Course>

  /** Удалить курс целиком (владелец или admin). */
  deleteCourse(actor: UserPublic, slug: string): Promise<void>

  /** Установить обложку курса (courses.manage). Принимает только растровые изображения. */
  setCourseCover(
    actor: UserPublic,
    slug: string,
    file: { name: string, data: Buffer },
  ): Promise<string>

  /** Убрать обложку курса (courses.manage). */
  removeCourseCover(actor: UserPublic, slug: string): Promise<void>

  /** Отдать обложку курса (доступ на просмотр курса). */
  getCourseCover(actor: UserPublic, slug: string): Promise<{ data: Buffer, mime: string } | null>

  /** Зачислить ученика (владелец или admin). */
  addStudent(actor: UserPublic, slug: string, username: string): Promise<Course>

  /** Исключить ученика (владелец или admin). */
  removeStudent(actor: UserPublic, slug: string, username: string): Promise<Course>

  // --- Материалы (шаг 3, specs/04-plugins.md) ---

  /** Материалы курса (пермишен materials.view, область роли). */
  listMaterials(actor: UserPublic, courseSlug: string): Promise<MaterialSummary[]>

  /** Материал целиком: payload плагина + санитизированный html + оглавление. */
  getMaterial(actor: UserPublic, courseSlug: string, materialSlug: string): Promise<Material | null>

  /** Создать материал (materials.create, владелец курса или admin). */
  createMaterial(
    actor: UserPublic,
    courseSlug: string,
    input: { title: string, type: string, content: string, links?: ExternalLink[], groups?: string[] },
  ): Promise<MaterialSummary>

  /** Обновить название, содержимое и/или блок ссылок материала (materials.edit). */
  updateMaterial(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    patch: { title?: string, content?: string, links?: ExternalLink[], groups?: string[] },
  ): Promise<Material>

  /** Удалить материал вместе с содержимым (materials.edit). */
  deleteMaterial(actor: UserPublic, courseSlug: string, materialSlug: string): Promise<void>

  // --- квизы «Закрепление материала» (specs/13-quizzes.md) ---

  /** Сводки квизов темы + статистика ученика (myAttempts/myBestScore). */
  listQuizzes(actor: UserPublic, courseSlug: string, materialSlug: string): Promise<QuizSummary[]>

  /** Квиз целиком. Ученик получает версию без решений (correct/blanks.answers/correctOrder). */
  getQuiz(actor: UserPublic, courseSlug: string, materialSlug: string, quizId: string): Promise<Quiz | null>

  /** Создать квиз (materials.edit). */
  createQuiz(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    input: { title: string, showAnswers?: boolean, questions: Quiz['questions'] },
  ): Promise<Quiz>

  /** Обновить квиз (materials.edit). */
  updateQuiz(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    quizId: string,
    patch: { title?: string, showAnswers?: boolean, questions?: Quiz['questions'] },
  ): Promise<Quiz>

  /** Удалить квиз со всеми попытками (materials.edit). */
  deleteQuiz(actor: UserPublic, courseSlug: string, materialSlug: string, quizId: string): Promise<void>

  /** Сабмит попытки: авто-оценка на сервере, запись в answers/<username>.yml. */
  submitQuizAttempt(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    quizId: string,
    answers: Record<string, unknown>,
  ): Promise<{ attempt: QuizAttempt, results: Record<string, { correct: boolean, score: number }> }>

  /** Попытки: ученик — только свои; учитель (materials.edit) — все. */
  listQuizAttempts(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    quizId: string,
  ): Promise<{ username: string, attempts: QuizAttempt[] }[]>

  /** Приложить файл к материалу (materials.edit). Возвращает имя файла. */
  addAttachment(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    file: { name: string, data: Buffer },
  ): Promise<string>

  /** Удалить вложение (materials.edit). */
  removeAttachment(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    name: string,
  ): Promise<void>

  /** Выдать вложение (materials.view): данные + mime. */
  getAttachment(
    actor: UserPublic,
    courseSlug: string,
    materialSlug: string,
    name: string,
  ): Promise<{ data: Buffer, mime: string } | null>

  // --- Домашние задания (шаг 4) ---

  /** Задания курса: учитель видит все, ученик — только выданные ему. */
  listAssignments(actor: UserPublic, courseSlug: string): Promise<AssignmentSummary[]>

  /** Задание целиком (учитель — любое, ученик — выданное ему). */
  getAssignment(actor: UserPublic, courseSlug: string, assignmentSlug: string): Promise<Assignment | null>

  /** Создать задание (assignments.create, владелец курса или admin). */
  createAssignment(
    actor: UserPublic,
    courseSlug: string,
    input: {
      title: string
      type: 'general' | 'private'
      audience?: string[]
      due?: string | null
      maxPoints?: number | null
      description?: string
      allowResubmit?: boolean
      links?: ExternalLink[]
      groups?: string[]
    },
  ): Promise<AssignmentSummary>

  /** Обновить задание: поля, описание и/или статус draft↔published. */
  updateAssignment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    patch: {
      title?: string
      type?: 'general' | 'private'
      audience?: string[]
      due?: string | null
      maxPoints?: number | null
      description?: string
      status?: 'draft' | 'published'
      allowResubmit?: boolean
      links?: ExternalLink[]
      groups?: string[]
    },
  ): Promise<Assignment>

  /** Удалить задание вместе со сдачами. */
  deleteAssignment(actor: UserPublic, courseSlug: string, assignmentSlug: string): Promise<void>

  /** Приложить файл к заданию (assignments.edit). Возвращает имя файла. */
  addAssignmentAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    file: { name: string, data: Buffer },
  ): Promise<string>

  /** Удалить вложение задания (assignments.edit). */
  removeAssignmentAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    name: string,
  ): Promise<void>

  /** Выдать вложение задания (assignments.view): данные + mime. */
  getAssignmentAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    name: string,
  ): Promise<{ data: Buffer, mime: string } | null>

  /** Ученик сдаёт/пересдаёт работу (только по выданному заданию). */
  submitAssignment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    answer: string,
  ): Promise<Submission>

  /** Своя сдача ученика по заданию (или null). */
  getOwnSubmission(actor: UserPublic, courseSlug: string, assignmentSlug: string): Promise<Submission | null>

  /** Сдачи по заданию — только учителю (submissions.view.all). */
  listSubmissions(actor: UserPublic, courseSlug: string, assignmentSlug: string): Promise<Submission[]>

  /** Деталь сдачи одного ученика + история версий — только учителю. */
  getSubmissionDetail(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
  ): Promise<{ submission: Submission, history: SubmissionVersion[] }>

  /** Переопределить правило пересдачи для ученика (null — к общему). */
  setResubmitOverride(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    allowed: boolean | null,
  ): Promise<Assignment>

  /** Поставить оценку и комментарий, вернуть работу ученику. */
  gradeSubmission(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    input: { grade: number | null, feedback: string },
  ): Promise<Submission>

  /** Тред комментариев сдачи: ученику — свой, проверяющему — любой. */
  listSubmissionComments(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
  ): Promise<SubmissionComment[]>

  /** Добавить комментарий в тред сдачи (markdown → html на сервере). */
  addSubmissionComment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    text: string,
  ): Promise<SubmissionComment>

  /** Приложить файл к своей сдаче (только ученику-владельцу). */
  addSubmissionAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    file: { name: string, data: Buffer },
  ): Promise<string>

  /** Удалить вложение сдачи (владелец или проверяющий). */
  removeSubmissionAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    name: string,
  ): Promise<void>

  /** Скачать вложение сдачи (участники треда). */
  getSubmissionAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    name: string,
  ): Promise<{ data: Buffer, mime: string } | null>

  /** Скачать вложение конкретной версии сдачи из истории. */
  getSubmissionHistoryAttachment(
    actor: UserPublic,
    courseSlug: string,
    assignmentSlug: string,
    username: string,
    file: string,
    name: string,
  ): Promise<{ data: Buffer, mime: string } | null>

  /** Лента курса (stream): участникам курса. */
  listStreamPosts(actor: UserPublic, courseSlug: string): Promise<StreamPost[]>

  /** Глобальная лента: посты всех курсов, доступных actor. */
  listStreamFeed(actor: UserPublic): Promise<StreamFeedPost[]>

  /** Журналы оценок по всем доступным курсам. */
  listGradebooks(actor: UserPublic): Promise<GradebookSection[]>

  /** Новый пост в ленте (участник курса). groups — целевые группы (default [public]). */
  addStreamPost(actor: UserPublic, courseSlug: string, text: string, groups?: string[]): Promise<StreamPost>

  /** Время последнего поста автора в ленте курса (ISO) или null. */
  lastStreamPostAt(actor: UserPublic, courseSlug: string): Promise<string | null>

  // --- Группы учащихся курса ---

  /** Группы курса (участникам — для фильтров/селекторов). */
  listGroups(actor: UserPublic, courseSlug: string): Promise<CourseGroup[]>

  /** Создать группу (courses.roster.manage). members ⊆ roster. */
  createGroup(actor: UserPublic, courseSlug: string, input: { title: string, members?: string[] }): Promise<CourseGroup>

  /** Переименовать группу и/или заменить состав. */
  updateGroup(actor: UserPublic, courseSlug: string, groupId: string, patch: { title?: string, members?: string[] }): Promise<CourseGroup>

  /** Удалить группу: контент отвязывается (groups → безгрупповой), не удаляется. */
  deleteGroup(actor: UserPublic, courseSlug: string, groupId: string): Promise<void>

  // --- Журнал посещаемости (courses/<slug>/attendance/) ---

  /** Записи журнала, отсортированные по дате (новые первыми). courses.attendance.view. */
  listAttendance(actor: UserPublic, courseSlug: string): Promise<AttendanceEntry[]>

  /** Создать запись журнала (courses.attendance.manage — владелец/admin). */
  createAttendance(
    actor: UserPublic,
    courseSlug: string,
    input: { date: string, title?: string, comment?: string },
  ): Promise<AttendanceEntry>

  /** Обновить запись: дата/подпись/комментарий/отметки (manage). marks — полная замена карты. */
  updateAttendance(
    actor: UserPublic,
    courseSlug: string,
    entryId: string,
    patch: { date?: string, title?: string | null, comment?: string | null, marks?: Record<string, AttendanceMark> },
  ): Promise<AttendanceEntry>

  /** Удалить запись журнала (manage). */
  deleteAttendance(actor: UserPublic, courseSlug: string, entryId: string): Promise<void>

  // --- Недельное расписание курса (courses/<slug>/schedule.yml, specs/07) ---

  /**
   * Слоты расписания, видимые actor: schedule.view в области роли;
   * ученик получает только общие слоты и слоты своих групп.
   */
  getSchedule(actor: UserPublic, courseSlug: string): Promise<CourseSchedule>

  /**
   * Полная замена слотов расписания (schedule.manage — владелец/admin).
   * id слота сохраняется, если передан; иначе генерируется.
   */
  updateSchedule(
    actor: UserPublic,
    courseSlug: string,
    slots: Array<{
      id?: string
      repeat?: ScheduleRepeat
      weekday?: number
      date?: string
      time: string
      durationMin: number
      groups?: string[]
      color?: string
      note?: string
    }>,
  ): Promise<CourseSchedule>

  /** Тред комментариев поста ленты (участник курса). */
  listStreamComments(
    actor: UserPublic,
    courseSlug: string,
    postId: string,
  ): Promise<StreamComment[]>

  /** Добавить комментарий к посту ленты (markdown → html на сервере). */
  addStreamComment(
    actor: UserPublic,
    courseSlug: string,
    postId: string,
    text: string,
  ): Promise<StreamComment>

  /** Журнал оценок: матрица ученик × задание. Ученику — только своя строка. */
  getGradebook(actor: UserPublic, courseSlug: string): Promise<Gradebook>

  // --- Трекинг внешних ссылок ---

  /**
   * Записать переход по внешней ссылке.
   * entity: 'topic:<materialId>' | 'assign:<assignmentId>' | 'sub:<aidId>:<username>'.
   * Проверяет доступ actor к сущности (или молча пропускает запись).
   */
  recordLinkClick(
    actor: UserPublic,
    courseSlug: string,
    entity: string,
    url: string,
  ): Promise<void>

  /** Статистика переходов по сущности — только проверяющим (учитель/admin). */
  getLinkStats(
    actor: UserPublic,
    courseSlug: string,
    entity: string,
  ): Promise<LinkStat[]>
}
