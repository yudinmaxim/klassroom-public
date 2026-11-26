import { courseSlugSchema, parseParam, requireUser } from '../../../lib/validation'

/** Убрать обложку курса (courses.manage). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))

  await useContentStore().removeCourseCover(actor, slug)
  return { ok: true }
})
