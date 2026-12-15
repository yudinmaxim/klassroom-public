/**
 * Модалка, состояние которой живёт в query-параметре роута.
 *
 * - open(value)  → router.push: модалка = отдельная запись истории,
 *   «Назад» браузера закрывает её как обычный переход.
 * - close()      → router.back(), если запись добавили мы (модалка
 *   исчезает из истории — «Назад» ведёт на страницу до неё);
 *   иначе router.replace без параметра (deep-link/перезагрузка —
 *   записи в нашей истории нет, удалять нечего).
 * - Пользователь ушёл «Назад» сам → параметр пропадает, модалка
 *   закрывается через watch на routeValue у вызывающего кода.
 *
 * Значение параметра — непрозрачный id/ключ, который страница сама
 * разворачивает в нужный объект. Одновременно открыта одна модалка
 * на параметр; разные модалки — разные параметры.
 */
export function useRouteModal(param: string) {
  const route = useRoute()
  const router = useRouter()

  const routeValue = computed(() => {
    const v = route.query[param]
    return typeof v === 'string' && v ? v : null
  })

  // useState — флаг общий для всех вызовов composable на этом параметре
  // (кнопка «открыть» на странице и «закрыть» внутри модалки — разные компоненты).
  const pushed = useState<boolean>(`route-modal-pushed:${param}`, () => false)

  // «Назад» закрыл модалку без нашего close() — флаг пуша сбрасываем.
  watch(routeValue, (v) => { if (!v) pushed.value = false })

  function open(value: string) {
    if (routeValue.value === value) return
    pushed.value = true
    return router.push({ query: { ...route.query, [param]: value } })
  }

  async function removeParam() {
    const { [param]: _omit, ...rest } = route.query
    await router.replace({ query: rest })
  }

  /** Ждём, пока router.back() реально сменит маршрут (или таймаут). */
  function waitForRoute(timeoutMs = 600): Promise<void> {
    return new Promise((resolve) => {
      const stop = watch(() => route.fullPath, () => { stop(); resolve() }, { flush: 'post' })
      setTimeout(() => { stop(); resolve() }, timeoutMs)
    })
  }

  async function close() {
    if (!routeValue.value) {
      pushed.value = false
      return
    }
    if (pushed.value) {
      pushed.value = false
      // back() асинхронен и может вернуть на другую запись с ТЕМ ЖЕ
      // параметром (из модалки успели открыть вложенную) — тогда модалка
      // осталась бы открытой. После возврата убираем остаток сами.
      void router.back()
      await waitForRoute()
    }
    if (routeValue.value) await removeParam()
  }

  return { routeValue, open, close }
}
