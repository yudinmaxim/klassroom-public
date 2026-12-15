import { assignmentSlugSchema, commentBodySchema, courseSlugSchema, parseJson, parseParam, requireUser, usernameSchema } from '../../../../../../../lib/validation'
import { emitToUsernames } from '../../../../../../../lib/events'
import { cooldownLeft, lastByAuthor, markAction, releaseAction } from '../../../../../../../lib/rate-limit'

/** Одно сообщение в обсуждении раз в 5 минут (серверный лимит от флуда). */
const COMMENT_COOLDOWN_MS = 5 * 60 * 1000

/**
 * Добавить комментарий в тред сдачи. После записи — уведомление второй
 * стороне: ученик → учителю курса, учитель → ученику.
 *
 * Частота: не чаще одного сообщения за 5 минут на пользователя в треде.
 * Последний комментарий читается с диска (лимит переживает рестарт),
 * до записи ставится резерв в памяти.
 */
export default defineEventHandler(async (event) => {
  const actor = await requireUser(event)
  const slug = parseParam(courseSlugSchema, getRouterParam(event, 'course'))
  const aid = parseParam(assignmentSlugSchema, getRouterParam(event, 'id'))
  const username = parseParam(usernameSchema, getRouterParam(event, 'username'))
  const body = await parseJson(event, commentBodySchema)

  const store = useContentStore()
  const key = `submission-comment:${slug}:${aid}:${username}:${actor.username}`
  const comments = await store.listSubmissionComments(actor, slug, aid, username)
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
    comment = await store.addSubmissionComment(actor, slug, aid, username, body.text)
  } catch (e) {
    releaseAction(key, reservedAt)
    throw e
  }

  try {
    const course = await store.getCourse(actor, slug)
    let title = aid
    try {
      title = (await store.getAssignment(actor, slug, aid))?.title ?? aid
    } catch { /* нет права view — берём slug */ }
    const url = `/courses/${slug}/assignments/${aid}`
    const payload = {
      type: 'comment.created' as const,
      course: slug,
      title,
      url,
      actor: actor.pseudonym,
      username,
      at: new Date().toISOString(),
    }
    // автор-ученик → учителю курса; автор-учитель → ученику;
    // себе уведомление о своём же комментарии не шлём
    const recipients = (actor.username === username
      ? (course?.teacher ? [course.teacher] : [])
      : [username]).filter(u => u !== actor.username)
    if (recipients.length) emitToUsernames(recipients, payload)
  } catch {
    // уведомление не должно ломать уже записанный комментарий
  }

  return comment
})
