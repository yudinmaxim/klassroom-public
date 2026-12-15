/**
 * Кулдаун отправки сообщений (сервер разрешает одно сообщение за окно).
 *
 * lastAtMs — время последнего своего сообщения из уже загруженного списка
 * (работает после перезагрузки страницы). blockFor() держит паузу по
 * retryAfter из ответа 429, пока список не обновился. Таймер стартует
 * только после монтирования — без hydration-mismatch.
 */
export function useSendCooldown(lastAtMs: () => number, windowMs = 5 * 60 * 1000) {
  const mounted = ref(false)
  const now = ref(0)
  const blockedUntil = ref(0)
  let tick: ReturnType<typeof setInterval> | null = null

  onMounted(() => {
    mounted.value = true
    now.value = Date.now()
    tick = setInterval(() => { now.value = Date.now() }, 1000)
  })
  onBeforeUnmount(() => { if (tick) clearInterval(tick) })

  /** Остаток кулдауна в секундах (0 — можно отправлять). */
  const secs = computed(() => {
    if (!mounted.value) return 0
    const until = Math.max(lastAtMs() + windowMs, blockedUntil.value)
    return Math.max(0, Math.ceil((until - now.value) / 1000))
  })

  /** Таймер в виде M:SS. */
  const text = computed(() =>
    `${Math.floor(secs.value / 60)}:${String(secs.value % 60).padStart(2, '0')}`,
  )

  /** Пауза из ответа сервера (retryAfter, сек). */
  function blockFor(retryAfter: number) {
    if (retryAfter > 0) blockedUntil.value = Date.now() + retryAfter * 1000
  }

  /** Сброс паузы при смене треда. */
  function reset() {
    blockedUntil.value = 0
  }

  return { secs, text, blockFor, reset }
}
