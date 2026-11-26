import { courseSlugSchema, materialSlugSchema, parseJson, parseParam, quizAnswersBodySchema, quizIdParamSchema, requireUser } from '../../../../../../../../lib/validation'

/** Сдать попытку: сервер авто-оценивает и сохраняет в answers/<username>.yml. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const quizId = parseParam(quizIdParamSchema, getRouterParam(event, 'quiz'))
  const body = await parseJson(event, quizAnswersBodySchema)

  return useContentStore().submitQuizAttempt(actor, slug, materialSlug, quizId, body.answers)
})
