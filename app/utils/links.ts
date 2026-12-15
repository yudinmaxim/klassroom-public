import type { ExternalLink } from '#shared/types'
import { normalizeExternalUrl, isHttpUrl, urlDomain } from '#shared/url'
import { extractExternalLinks } from '~/utils/file-ref'

/**
 * Синхронизация ссылок: http(s)-ссылки из markdown-текста дописываются
 * в блок «Ссылки» формы (дедуп по нормализованному url, лимит 50).
 */
export function syncExternalLinks(links: ExternalLink[], content: string) {
  for (const l of extractExternalLinks(content)) {
    const url = normalizeExternalUrl(l.url)
    if (!isHttpUrl(url)) continue
    if (links.some(x => normalizeExternalUrl(x.url.trim()) === url)) continue
    if (links.length >= 50) break
    links.push({ title: (l.title || urlDomain(url)).slice(0, 120), url })
  }
}

/** Ссылки формы → payload API: trim, нормализация url, только http(s). */
export function validExternalLinks(links: ExternalLink[]) {
  return links
    .map(l => ({ title: l.title.trim(), url: normalizeExternalUrl(l.url.trim()) }))
    .filter(l => l.title && isHttpUrl(l.url))
}
