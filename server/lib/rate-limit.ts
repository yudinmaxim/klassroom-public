/**
 * In-memory rate-limit (specs/06-deployment.md). Не пишет IP в логи:
 * счётчики живут только в памяти процесса и умирают при рестарте.
 */
interface Bucket {
  failures: number
  firstFailureAt: number
}

const buckets = new Map<string, Bucket>()

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILURES = 5

function sweep(): void {
  const now = Date.now()
  for (const [key, b] of buckets) {
    if (now - b.firstFailureAt > WINDOW_MS) buckets.delete(key)
  }
}

export function isRateLimited(key: string): boolean {
  sweep()
  const b = buckets.get(key)
  if (!b) return false
  return b.failures >= MAX_FAILURES && Date.now() - b.firstFailureAt <= WINDOW_MS
}

export function recordFailure(key: string): void {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || now - b.firstFailureAt > WINDOW_MS) {
    buckets.set(key, { failures: 1, firstFailureAt: now })
    return
  }
  b.failures += 1
}

export function clearFailures(key: string): void {
  buckets.delete(key)
}

// --- кулдаун действий: не чаще одного действия за окно ---

const lastActions = new Map<string, number>()

/**
 * Остаток кулдауна для ключа, мс (0 — действие разрешено).
 * notBeforeMs — уже известное время последнего действия из сохранённых
 * данных, чтобы лимит переживал рестарт процесса.
 */
export function cooldownLeft(key: string, windowMs: number, notBeforeMs = 0): number {
  const last = Math.max(lastActions.get(key) ?? 0, notBeforeMs || 0)
  return Math.max(0, last + windowMs - Date.now())
}

/**
 * Зарезервировать действие прямо сейчас. Резерв закрывает гонку двух
 * параллельных запросов до записи на диск; возвращает метку для release.
 */
export function markAction(key: string): number {
  const at = Date.now()
  lastActions.set(key, at)
  return at
}

/** Откатить резерв, если действие не удалось (запись не произошла). */
export function releaseAction(key: string, at: number): void {
  if (lastActions.get(key) === at) lastActions.delete(key)
}

/** Время последнего сообщения автора в списке (по createdAt), мс; 0 — если нет. */
export function lastByAuthor(items: { author: string, createdAt: string }[], author: string): number {
  let last = 0
  for (const it of items) {
    if (it.author !== author) continue
    const at = Date.parse(it.createdAt)
    if (at > last) last = at
  }
  return last
}
