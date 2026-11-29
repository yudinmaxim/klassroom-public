import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'

/** Удалить запись журнала посещаемости. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'id записи обязателен' })
  await useContentStore().deleteAttendance(actor, slug, id)
  return { ok: true }
})
