import { courseSlugSchema, parseJson, parseParam, requireUser, updateGroupBodySchema } from '../../../../lib/validation'

/** Переименовать группу и/или заменить состав. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const gid = getRouterParam(event, 'id')
  if (!gid) throw createError({ statusCode: 400, message: 'groupId обязателен' })
  const body = await parseJson(event, updateGroupBodySchema)
  return useContentStore().updateGroup(actor, slug, gid, body)
})
