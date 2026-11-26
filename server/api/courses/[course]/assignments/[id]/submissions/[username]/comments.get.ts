import { assignmentSlugSchema, courseSlugSchema, parseParam, requireUser, usernameSchema } from '../../../../../../../lib/validation'

/** Тред комментариев сдачи (specs/10): ученику — своя, проверяющему — любая. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  return useContentStore().listSubmissionComments(actor, slug, aid, username)
})
