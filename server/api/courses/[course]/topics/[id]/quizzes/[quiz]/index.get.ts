import { courseSlugSchema, materialSlugSchema, parseParam, quizIdParamSchema, requireUser } from '../../../../../../../lib/validation'
import { httpError } from '../../../../../../../lib/errors'

/** Проверка целиком; ученику — срезанная версия без правильных ответов. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const quizId = parseParam(quizIdParamSchema, getRouterParam(event, 'quiz'))

  const quiz = await useContentStore().getQuiz(actor, slug, materialSlug, quizId)
  if (!quiz) httpError(404, 'Проверка не найдена')
  return { quiz }
})
