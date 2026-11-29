import { courseSlugSchema, parseJson, parseParam, requireUser, updateAttendanceBodySchema } from '../../../../lib/validation'

/** Обновить запись журнала: дата/подпись/комментарий/отметки. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, message: 'id записи обязателен' })
  const body = await parseJson(event, updateAttendanceBodySchema)
  return useContentStore().updateAttendance(actor, slug, id, body)
})
