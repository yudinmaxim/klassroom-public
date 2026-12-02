/**
 * markdown → { html, toc } для демо: используем серверный рендерер
 * как есть (он изоморфный — markdown-it/sanitize-html браузерно-безопасны).
 * trackEntity не передаём: внешние ссылки остаются прямыми https://
 * (эндпоинт /go с трекингом кликов в статик-демке недоступен).
 */
import { renderDocMarkdown } from '../../../server/lib/md'
import type { TocItem } from '#shared/types'

interface Ctx {
  courseSlug: string
  materialSlug: string
  linkTitles?: Record<string, string>
  attachments?: string[]
}

export function renderMd(source: string, ctx: Ctx): { html: string, toc: TocItem[] } {
  const r = renderDocMarkdown(source, {
    courseSlug: ctx.courseSlug,
    materialSlug: ctx.materialSlug,
    linkTitles: ctx.linkTitles,
    attachments: ctx.attachments ?? [],
  })
  return { html: r.html, toc: r.toc as TocItem[] }
}
