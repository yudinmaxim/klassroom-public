import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'

/** Недельное расписание курса (schedule.view — проверяет адаптер). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  return useContentStore().getSchedule(actor, slug)
})
