import { courseSlugSchema, materialSlugSchema, parseJson, parseParam, quizIdParamSchema, requireUser, updateQuizBodySchema } from '../../../../../../../lib/validation'
import { emitToCourse } from '../../../../../../../lib/events'

/** Обновить проверку (название, showAnswers, вопросы). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const quizId = parseParam(quizIdParamSchema, getRouterParam(event, 'quiz'))
  const body = await parseJson(event, updateQuizBodySchema)

  const quiz = await useContentStore().updateQuiz(actor, slug, materialSlug, quizId, body)

  await emitToCourse(actor, slug, {
    type: 'material.updated',
    course: slug,
    title: quiz.title,
    url: `/courses/${slug}/topics/${materialSlug}`,
    actor: actor.pseudonym,
    at: new Date().toISOString(),
  })

  return { quiz }
})
