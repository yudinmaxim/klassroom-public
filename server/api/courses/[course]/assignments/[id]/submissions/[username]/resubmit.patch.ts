import { assignmentSlugSchema, courseSlugSchema, parseJson, parseParam, requireUser, resubmitOverrideBodySchema, usernameSchema } from '../../../../../../../lib/validation'

/** Переопределить правило пересдачи для конкретного ученика (allowed: null — к общему). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  const body = await parseJson(event, resubmitOverrideBodySchema)
  const assignment = await useContentStore().setResubmitOverride(actor, slug, aid, username, body.allowed)
  return { assignment }
})
