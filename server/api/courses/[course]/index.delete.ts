import { courseSlugSchema, parseParam, requireUser } from '../../../lib/validation'

/** Удалить курс целиком. Право (courses.manage по области) проверяет адаптер. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  await useContentStore().deleteCourse(actor, slug)
  return { ok: true }
})
