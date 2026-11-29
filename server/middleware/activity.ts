import { readSessionUser } from '../lib/sessions'

/**
 * Пассивный трекинг активности: любой авторизованный запрос к /api/*
 * обновляет lastSeenAt и добавляет текущий день в activity/users/<u>.yml.
 * Троттлинг в памяти — не чаще раза в минуту на пользователя, чтобы
 * частые запросы (SSE, поллинг) не плодили записи на диск.
 */
const TOUCH_INTERVAL_MS = 60_000
const lastTouch = new Map<string, number>()

export default defineEventHandler(async (event) => {
  if (!getRequestURL(event).pathname.startsWith('/api/')) return

  const user = await readSessionUser(event)
  if (!user) return

  const now = Date.now()
  if (now - (lastTouch.get(user.username) ?? 0) < TOUCH_INTERVAL_MS) return
  lastTouch.set(user.username, now)

  // не блокируем запрос записью на диск; ошибки глотаем — трекинг не критичен
  void useActivity().record(user.username).catch(() => {})
})
