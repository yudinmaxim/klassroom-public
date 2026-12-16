import { assignmentSlugSchema, attachmentNameSchema, courseSlugSchema, parseParam, requireUser } from '../../../../../../lib/validation'

/** Удалить вложение задания (assignments.edit). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const assignmentSlug = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const name = attachmentNameSchema.parse(decodeURIComponent(getRouterParam(event, 'name') ?? ''))

  await useContentStore().removeAssignmentAttachment(actor, slug, assignmentSlug, name)
  return { ok: true }
})
