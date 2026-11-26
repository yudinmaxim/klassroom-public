import { courseSlugSchema, parseParam, requireUser } from '../../../../lib/validation'
import { httpError } from '../../../../lib/errors'

/** Список материалов курса (пермишен materials.view проверяет адаптер). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))

  if (!await useContentStore().getCourse(actor, slug)) httpError(404, 'Курс не найден')
  return { materials: await useContentStore().listMaterials(actor, slug) }
})
