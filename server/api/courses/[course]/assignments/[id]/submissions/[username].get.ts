import { assignmentSlugSchema, courseSlugSchema, parseParam, requireUser, usernameSchema } from '../../../../../../lib/validation'

/** Деталь сдачи ученика + история версий — учителю. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  return await useContentStore().getSubmissionDetail(actor, slug, aid, username)
})
