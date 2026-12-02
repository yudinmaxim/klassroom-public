import { courseSlugSchema, parseJson, parseParam, requireUser, updateScheduleBodySchema } from '../../../../lib/validation'

/** Полная замена слотов расписания (schedule.manage — проверяет адаптер). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const body = await parseJson(event, updateScheduleBodySchema)
  return useContentStore().updateSchedule(actor, slug, body.slots)
})
