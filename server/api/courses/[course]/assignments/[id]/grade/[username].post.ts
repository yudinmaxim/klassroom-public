import { assignmentSlugSchema, courseSlugSchema, gradeSubmissionBodySchema, parseJson, parseParam, requireUser, usernameSchema } from '../../../../../../lib/validation'
import { emitToUsernames } from '../../../../../../lib/events'

/** Учитель ставит оценку и возвращает работу ученику. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  const body = await parseJson(event, gradeSubmissionBodySchema)
  const submission = await useContentStore().gradeSubmission(actor, slug, aid, username, body)

  // уведомление ученику: работа проверена (оценка/комментарий — в detail)
  const assignment = await useContentStore().getAssignment(actor, slug, aid)
  await emitToUsernames([username], {
    type: 'submission.graded',
    course: slug,
    title: assignment?.title ?? 'Задание',
    url: `/courses/${slug}/assignments/${aid}`,
    actor: actor.pseudonym,
    detail: submission.grade !== null ? `оценка: ${submission.grade}` : undefined,
    at: new Date().toISOString(),
  })

  return { submission }
})
