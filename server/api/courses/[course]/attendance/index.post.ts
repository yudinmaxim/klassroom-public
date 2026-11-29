import { courseSlugSchema, createAttendanceBodySchema, parseJson, parseParam, requireUser } from '../../../../lib/validation'

/** Создать запись журнала посещаемости (courses.attendance.manage — проверяет адаптер). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const body = await parseJson(event, createAttendanceBodySchema)
  return useContentStore().createAttendance(actor, slug, body)
})
