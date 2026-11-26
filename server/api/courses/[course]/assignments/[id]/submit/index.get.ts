import { assignmentSlugSchema, courseSlugSchema, parseParam, requireUser } from '../../../../../../lib/validation'

/** Своя сдача ученика по заданию. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const submission = await useContentStore().getOwnSubmission(actor, slug, aid)
  return { submission }
})
