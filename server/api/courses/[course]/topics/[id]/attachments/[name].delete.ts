import { attachmentNameSchema, courseSlugSchema, materialSlugSchema, parseParam, requireUser } from '../../../../../../lib/validation'

/** Удалить вложение (materials.edit). */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const materialSlug = parseParam(materialSlugSchema, getRouterParam(event, 'id'))
  const name = attachmentNameSchema.parse(decodeURIComponent(getRouterParam(event, 'name') ?? ''))

  await useContentStore().removeAttachment(actor, slug, materialSlug, name)
  return { ok: true }
})
