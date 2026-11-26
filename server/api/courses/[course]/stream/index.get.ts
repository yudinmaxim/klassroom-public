import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'

/** Лента курса — участникам (canSee проверяет адаптер). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  return useContentStore().listStreamPosts(actor, slug)
})
