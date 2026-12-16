import { assignmentSlugSchema, courseSlugSchema, parseParam, requireUser } from '../../../../../../lib/validation'
import { httpError } from '../../../../../../lib/errors'

/** Лимит размера одного вложения. */
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024

/** Приложить файл к заданию (assignments.edit). multipart/form-data. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const assignmentSlug = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))

  const parts = await readMultipartFormData(event)
  const filePart = parts?.find(p => p.filename && p.name === 'file')
  if (!filePart) httpError(400, 'Ожидается файл в поле «file»')
  if (filePart.data.length > MAX_ATTACHMENT_BYTES) {
    httpError(400, 'Файл больше 10 МБ')
  }
  if (!filePart.data.length) httpError(400, 'Файл пустой')

  const name = await useContentStore().addAssignmentAttachment(actor, slug, assignmentSlug, {
    name: filePart.filename,
    data: filePart.data,
  })
  return { name }
})
