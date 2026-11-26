import { courseSlugSchema, materialSlugSchema, parseJson, parseParam, quizBodySchema, requireUser } from '../../../../../../lib/validation'
import { emitToCourse } from '../../../../../../lib/events'

/** Создать проверку в теме (materials.edit). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const body = await parseJson(event, quizBodySchema)

  const quiz = await useContentStore().createQuiz(actor, slug, materialSlug, body)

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
