import { assignmentSlugSchema, courseSlugSchema, parseParam, requireUser } from '../../../../../lib/validation'

/** Удалить задание со всеми сдачами. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  await useContentStore().deleteAssignment(actor, slug, aid)
  return { ok: true }
})
