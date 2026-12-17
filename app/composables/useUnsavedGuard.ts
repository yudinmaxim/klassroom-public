import type { Ref } from 'vue'

/**
 * Защита от ухода с редактора без сохранения.
 * - onBeforeRouteLeave + beforeunload при dirty;
 * - leaveConfirmOpen/answerLeave — для ConfirmModal «Уйти без сохранения?».
 *
 * Возвращает также `guard` — если нужно навесить onBeforeRouteLeave
 * нестандартно (composable вешает его сам при вызове в setup).
 */
export function useUnsavedGuard(dirty: Ref<boolean>, notSavedMessage: string) {
  const leaveConfirmOpen = ref(false)
  let leaveResolve: ((v: boolean) => void) | null = null

  const guard = (to: { path: string }, from: { path: string }) => {
    if (!dirty.value) return true
    // смена только query (открытие/закрытие модалок, вкладки-параметры)
    // не уводит со страницы — спрашивать «уйти без сохранения?» не надо
    if (to.path === from.path) return true
    return new Promise<boolean>((resolve) => {
      leaveResolve = resolve
      leaveConfirmOpen.value = true
    })
  }
  onBeforeRouteLeave(guard)

  function answerLeave(stay: boolean) {
    leaveConfirmOpen.value = false
    leaveResolve?.(stay)
    leaveResolve = null
  }

  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (!dirty.value) return
    e.preventDefault()
    e.returnValue = ''
  }
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

  const leaveMessage = `${notSavedMessage}. Уйти без сохранения?`

  return { leaveConfirmOpen, answerLeave, leaveMessage }
}
