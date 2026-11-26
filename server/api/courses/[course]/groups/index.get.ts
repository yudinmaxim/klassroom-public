import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'

/** Группы курса — участникам (для селекторов/фильтров). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  return useContentStore().listGroups(actor, slug)
})
