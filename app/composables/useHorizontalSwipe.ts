import { onBeforeUnmount, onMounted, type Ref } from 'vue'

export interface SwipeOptions {
  /** dir = −1 — палец ушёл влево, +1 — вправо. */
  onSwipe: (dir: -1 | 1) => void
  /** Жест активен сейчас (например, только на корне вкладки). */
  enabled?: () => boolean
  /** Минимальное смещение по X, px. */
  threshold?: number
  /** Мёртвая зона у краёв экрана, px: там жест забирает браузер (назад/вперёд). */
  edge?: number
  /** Максимальная длительность, ms: дольше — это выделение текста, а не свайп. */
  maxDuration?: number
}

const X_SCROLL = new Set(['auto', 'scroll', 'overlay'])

/**
 * Стартовая точка жеста не должна быть в форме ввода или в контейнере,
 * который прокручивается по горизонтали (таблицы, код, расписание) —
 * иначе свайп «украдёт» их собственный скролл.
 */
function blocksSwipe(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null
  if (!el) return false
  if (el.closest('input, textarea, select, [contenteditable="true"], [data-no-swipe]')) return true
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    if (X_SCROLL.has(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1) return true
  }
  return false
}

/**
 * Горизонтальный свайп одним пальцем по элементу.
 *
 * Срабатывает только если:
 * - жест начался не у края экрана (там back/forward забирают iOS Safari
 *   и жестовая навигация Android);
 * - смещение по X ≥ threshold и доминирует над Y (вертикальный скролл не мешаем);
 * - жест короткий по времени (длинное нажатие-выделение не считается);
 * - не начался в поле ввода или горизонтально прокручиваемой области.
 */
export function useHorizontalSwipe(el: Ref<HTMLElement | null>, opts: SwipeOptions) {
  const threshold = opts.threshold ?? 70
  const edge = opts.edge ?? 32
  const maxDuration = opts.maxDuration ?? 800

  let startX = 0
  let startY = 0
  let startTime = 0
  let tracking = false

  function onStart(e: TouchEvent) {
    tracking = false
    // второй палец (пинч/мультитач) отменяет жест
    if (e.touches.length !== 1) return
    if (opts.enabled && !opts.enabled()) return
    const t = e.touches[0]!
    if (t.clientX < edge || t.clientX > window.innerWidth - edge) return
    if (blocksSwipe(e.target)) return
    startX = t.clientX
    startY = t.clientY
    startTime = Date.now()
    tracking = true
  }

  function onEnd(e: TouchEvent) {
    if (!tracking) return
    tracking = false
    const t = e.changedTouches[0]
    if (!t) return
    if (Date.now() - startTime > maxDuration) return
    const dx = t.clientX - startX
    const dy = t.clientY - startY
    if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return
    opts.onSwipe(dx < 0 ? -1 : 1)
  }

  function onCancel() {
    tracking = false
  }

  onMounted(() => {
    el.value?.addEventListener('touchstart', onStart, { passive: true })
    el.value?.addEventListener('touchend', onEnd, { passive: true })
    el.value?.addEventListener('touchcancel', onCancel, { passive: true })
  })
  onBeforeUnmount(() => {
    el.value?.removeEventListener('touchstart', onStart)
    el.value?.removeEventListener('touchend', onEnd)
    el.value?.removeEventListener('touchcancel', onCancel)
  })
}
