import { requirePermission } from '../../utils/can'
import { useActivity } from '../../utils/activity'

/**
 * Пассивная активность всех аккаунтов (пермишен users.activity.view).
 * { username → { lastSeenAt, days[] } } — для колонки «Активность» в админке.
 */
export default defineEventHandler(async (event) => {
  await requirePermission(event, 'users.activity.view')
  return { activity: await useActivity().list() }
})
