/**
 * Демо-режим (статическая сборка без Nitro): перехватываем fetch
 * на /api/* и обслуживаем из app/utils/demo/api.ts (localStorage).
 * Активируется только при runtimeConfig.public.demo === true.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  if (!config.public.demo) return

  // при деплое в подпапке (GitHub Pages) baseURL идёт перед /api/
  const base = (config.app?.baseURL ?? '/').replace(/\/$/, '')

  const originalFetch = globalThis.fetch.bind(globalThis)

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const url = new URL(rawUrl, globalThis.location?.origin ?? 'http://demo.local')
    let pathname = url.pathname
    if (base && pathname.startsWith(base)) pathname = pathname.slice(base.length) || '/'

    if (pathname.startsWith('/api/')) {
      let body: unknown
      if (init?.body && typeof init.body === 'string') {
        try { body = JSON.parse(init.body) } catch { body = init.body }
      } else if (input instanceof Request) {
        try { body = await input.clone().json() } catch { /* no body */ }
      }
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
      const { handleDemoApi } = await import('~/utils/demo/api')
      const res = await handleDemoApi({
        method,
        path: pathname,
        query: url.searchParams,
        body,
      })
      return new Response(JSON.stringify(res.body), {
        status: res.status,
        headers: { 'content-type': 'application/json' },
      })
    }
    return originalFetch(input, init)
  }

  // SSE /notify в статике не работает — глушим EventSource,
  // чтобы композабл useNotifications не спамил reconnect-ошибками.
  class DummyEventSource {
    readonly url: string
    constructor(url: string) { this.url = url }
    close() {}
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() { return false }
    onopen: unknown = null
    onmessage: unknown = null
    onerror: unknown = null
    readyState = 2 // CLOSED — useNotifications не будет реконнектить? зависит от реализации
  }
  // @ts-expect-error — подменяем глобал только в демо
  globalThis.EventSource = DummyEventSource
})
