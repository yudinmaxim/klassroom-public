import { commentBodySchema, courseSlugSchema, parseJson, parseParam, requireUser } from '../../../../../lib/validation'
import { emitToCourse } from '../../../../../lib/events'
import { cooldownLeft, lastByAuthor, markAction, releaseAction } from '../../../../../lib/rate-limit'

/** Одно сообщение в обсуждении раз в 5 минут (серверный лимит от флуда). */
const COMMENT_COOLDOWN_MS = 5 * 60 * 1000

/**
 * Новый комментарий к посту ленты курса. После записи — уведомление всем
 * участникам курса.
 *
 * Частота: не чаще одного сообщения за 5 минут на пользователя в треде.
 * Последний комментарий читается с диска (лимит переживает рестарт),
 * до записи ставится резерв в памяти — параллельные запросы не пройдут оба.
 */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const pid = getRouterParam(event, 'id')
  if (!pid) throw createError({ statusCode: 400, message: 'postId обязателен' })
  const body = await parseJson(event, commentBodySchema)

  const store = useContentStore()
  const key = `stream-comment:${slug}:${pid}:${actor.username}`
  const comments = await store.listStreamComments(actor, slug, pid)
  const left = cooldownLeft(key, COMMENT_COOLDOWN_MS, lastByAuthor(comments, actor.username))
  if (left > 0) {
    throw createError({
      statusCode: 429,
      message: 'Слишком часто: одно сообщение в обсуждении раз в 5 минут',
      data: { retryAfter: Math.ceil(left / 1000) },
    })
  }

  const reservedAt = markAction(key)
  let comment
  try {
    comment = await store.addStreamComment(actor, slug, pid, body.text)
  } catch (e) {
    releaseAction(key, reservedAt)
    throw e
  }

  const course = await store.getCourse(actor, slug)
  emitToCourse(actor, slug, {
    type: 'stream.comment.created',
    course: slug,
    title: course?.title ?? slug,
    url: `/courses/${slug}/stream?p=${pid}`,
    actor: actor.pseudonym,
    at: new Date().toISOString(),
  })

  return comment
})
