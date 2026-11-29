import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'

/** Записи журнала посещаемости + ростер (псевдонимы) для матрицы. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))

  const store = useContentStore()
  const entries = await store.listAttendance(actor, slug)

  // ростер с псевдонимами — как в GET …/roster
  const course = await store.getCourse(actor, slug)
  const roster: Array<{ username: string, pseudonym: string }> = []
  if (course) {
    const userStore = useUserStore()
    for (const username of course.students) {
      const u = await userStore.getUser(username)
      if (u) roster.push({ username: u.username, pseudonym: u.pseudonym })
    }
  }

  return { entries, roster }
})
