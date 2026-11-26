import { courseSlugSchema, materialSlugSchema, parseParam, requireUser } from '../../../../../lib/validation'
import { httpError } from '../../../../../lib/errors'

/** Материал целиком: payload плагина + санитизированный html + оглавление. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))

  const material = await useContentStore().getMaterial(actor, slug, materialSlug)
  if (!material) httpError(404, 'Материал не найден')
  return { material }
})
