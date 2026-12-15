import { onBeforeUnmount } from 'vue'

export interface TouchDragPayload {
  /** Подпись на «призраке», который едет за пальцем. */
  label: string
  /** Данные для дропа (markdown-ссылка). */
  data: string
}

export interface TouchDragOptions {
  /** CSS-селектор дроп-зон (по умолчанию — обёртка md-редактора). */
  selector?: string
  /** Вызывается при отпускании пальца над дроп-зоной. */
  onDrop: (target: HTMLElement, data: string) => void
}

/**
 * Перетаскивание пальцем/стилусом через Pointer Events.
 * HTML5 drag-and-drop на тач-экранах не стартует, поэтому источник
 * (ручка ссылки) вызывает onPointerDown, а композабл сам ведёт «призрак»,
 * ищет дроп-зону под пальцем через elementFromPoint, подсвечивает её,
 * автопрокручивает страницу у краёв экрана и отдаёт дроп в onDrop.
 * Мышь игнорируется — для неё остаётся нативный HTML5 DnD.
 */
export function useTouchDrag(opts: TouchDragOptions) {
  const selector = opts.selector ?? '.md-editor-wrap'
  const DRAG_THRESHOLD = 6
  const EDGE = 64
  const MAX_SPEED = 12

  interface Session {
    pointerId: number
    startX: number
    startY: number
    x: number
    y: number
    dragging: boolean
    payload: TouchDragPayload
    ghost: HTMLElement | null
    target: HTMLElement | null
    raf: number
  }

  let session: Session | null = null

  function targetAt(x: number, y: number): HTMLElement | null {
    const el = document.elementFromPoint(x, y)
    return el?.closest<HTMLElement>(selector) ?? null
  }

  function setTarget(next: HTMLElement | null) {
    if (!session || session.target === next) return
    session.target?.classList.remove('md-drop-target')
    session.target = next
    next?.classList.add('md-drop-target')
  }

  function moveGhost() {
    if (!session?.ghost) return
    session.ghost.style.transform = `translate3d(${session.x + 12}px, ${session.y - 16}px, 0)`
  }

  function autoScrollTick() {
    const s = session
    if (!s?.dragging) return
    const vh = window.innerHeight
    let dy = 0
    if (s.y < EDGE) dy = -Math.ceil(((EDGE - s.y) / EDGE) * MAX_SPEED)
    else if (s.y > vh - EDGE) dy = Math.ceil(((s.y - (vh - EDGE)) / EDGE) * MAX_SPEED)
    if (dy) {
      window.scrollBy(0, dy)
      setTarget(targetAt(s.x, s.y))
    }
    s.raf = requestAnimationFrame(autoScrollTick)
  }

  function startDragging(s: Session) {
    s.dragging = true
    const ghost = document.createElement('div')
    ghost.className = 'touch-drag-ghost'
    ghost.textContent = s.payload.label
    ghost.setAttribute('aria-hidden', 'true')
    document.body.appendChild(ghost)
    s.ghost = ghost
    moveGhost()
    setTarget(targetAt(s.x, s.y))
    s.raf = requestAnimationFrame(autoScrollTick)
  }

  function onMove(e: PointerEvent) {
    const s = session
    if (!s || e.pointerId !== s.pointerId) return
    s.x = e.clientX
    s.y = e.clientY
    if (!s.dragging) {
      const dx = e.clientX - s.startX
      const dy = e.clientY - s.startY
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      startDragging(s)
    }
    e.preventDefault()
    moveGhost()
    setTarget(targetAt(s.x, s.y))
  }

  function cleanup() {
    const s = session
    if (!s) return
    if (s.raf) cancelAnimationFrame(s.raf)
    s.ghost?.remove()
    s.target?.classList.remove('md-drop-target')
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('keydown', onKey)
    session = null
  }

  function onUp(e: PointerEvent) {
    const s = session
    if (!s || e.pointerId !== s.pointerId) return
    if (s.dragging) {
      const target = targetAt(e.clientX, e.clientY)
      const data = s.payload.data
      cleanup()
      if (target) opts.onDrop(target, data)
    } else {
      cleanup()
    }
  }

  function onCancel(e: PointerEvent) {
    if (!session || e.pointerId !== session.pointerId) return
    cleanup()
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') cleanup()
  }

  function onPointerDown(e: PointerEvent, payload: TouchDragPayload) {
    if (e.pointerType === 'mouse' || !e.isPrimary || session) return
    e.preventDefault()
    session = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      dragging: false,
      payload,
      ghost: null,
      target: null,
      raf: 0,
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
  }

  onBeforeUnmount(cleanup)

  return { onPointerDown }
}
