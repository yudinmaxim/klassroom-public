import { courseSlugSchema, materialSlugSchema, parseParam, requireUser } from '../../../../../lib/validation'

/** Удалить материал вместе с содержимым (materials.edit). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))

  await useContentStore().deleteMaterial(actor, slug, materialSlug)
  return { ok: true }
})
