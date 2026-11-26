import { assignmentSlugSchema, attachmentNameSchema, courseSlugSchema, parseParam, requireUser, usernameSchema } from '../../../../../../../../../../lib/validation'
import { httpError } from '../../../../../../../../../../lib/errors'

/** Скачать вложение конкретной версии сдачи из истории. */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  const file = getRouterParam(event, 'file') ?? ''
  const name = attachmentNameSchema.parse(decodeURIComponent(getRouterParam(event, 'name') ?? ''))

  const fileData = await useContentStore().getSubmissionHistoryAttachment(actor, slug, aid, username, file, name)
  if (!fileData) httpError(404, 'Файл не найден')

  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const inline = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'pdf', 'mp3', 'mp4', 'webm'].includes(ext)

  setHeader(event, 'content-type', fileData.mime)
  setHeader(event, 'x-content-type-options', 'nosniff')
  setHeader(event, 'content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`)
  setHeader(event, 'cache-control', 'private, no-cache')
  return fileData.data
})
