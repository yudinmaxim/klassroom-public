import { courseSlugSchema, materialSlugSchema, parseParam, requireUser } from '../../../../../../lib/validation'

/** Список проверок «Закрепление» темы (сводки; ученику — с его статистикой). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))

  const quizzes = await useContentStore().listQuizzes(actor, slug, materialSlug)
  return { quizzes }
})
