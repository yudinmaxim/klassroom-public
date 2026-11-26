import { assignmentSlugSchema, attachmentNameSchema, courseSlugSchema, parseParam, requireUser, usernameSchema } from '../../../../../../../../lib/validation'

/** Удалить вложение сдачи (владелец или проверяющий). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  const name = attachmentNameSchema.parse(decodeURIComponent(getRouterParam(event, 'name') ?? ''))

  await useContentStore().removeSubmissionAttachment(actor, slug, aid, username, name)
  return { ok: true }
})
