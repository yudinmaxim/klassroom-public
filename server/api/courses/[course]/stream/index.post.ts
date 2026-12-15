import { courseSlugSchema, parseJson, parseParam, requireUser, streamPostBodySchema } from '../../../../lib/validation'
import { emitToCourse } from '../../../../lib/events'
import { cooldownLeft, markAction, releaseAction } from '../../../../lib/rate-limit'

/** Одно сообщение в ленту курса раз в 5 минут (серверный лимит от флуда). */
const POST_COOLDOWN_MS = 5 * 60 * 1000

/**
 * Новый пост в ленте курса. После записи — уведомление всем
 * участникам курса (без эха автору на других устройствах — emitToCourse
 * добавляет автора в цели, это желаемо: мультидевайс).
 *
 * Частота: не чаще одного поста за 5 минут на пользователя в курсе.
 * Последний пост читается с диска (лимит переживает рестарт), а до записи
 * ставится резерв в памяти — два параллельных запроса не пройдут оба.
 */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const body = await parseJson(event, streamPostBodySchema)

  const store = useContentStore()
  const key = `stream:${slug}:${actor.username}`
  const lastAt = await store.lastStreamPostAt(actor, slug)
  const left = cooldownLeft(key, POST_COOLDOWN_MS, lastAt ? Date.parse(lastAt) : 0)
  if (left > 0) {
    throw createError({
      statusCode: 429,
      message: 'Слишком часто: одно сообщение в ленту раз в 5 минут',
      data: { retryAfter: Math.ceil(left / 1000) },
    })
  }

  const reservedAt = markAction(key)
  let post
  try {
    post = await store.addStreamPost(actor, slug, body.text, body.groups)
  } catch (e) {
    releaseAction(key, reservedAt)
    throw e
  }

  const course = await store.getCourse(actor, slug)
  emitToCourse(actor, slug, {
    type: 'stream.posted',
    course: slug,
    title: course?.title ?? slug,
    url: `/courses/${slug}/stream`,
    actor: actor.pseudonym,
    at: new Date().toISOString(),
  })

  return post
})
