import { courseSlugSchema, materialSlugSchema, parseParam, quizIdParamSchema, requireUser } from '../../../../../../../../lib/validation'

/** Попытки: учителю — все ученики, ученику — только свои. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const quizId = parseParam(quizIdParamSchema, getRouterParam(event, 'quiz'))

  const attempts = await useContentStore().listQuizAttempts(actor, slug, materialSlug, quizId)
  return { attempts }
})
