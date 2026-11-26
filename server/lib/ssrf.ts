import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { httpError } from './errors'

/**
 * SSRF-защита для серверных запросов по пользовательским URL
 * (link-title, будущие preview/парсеры). Политика: только публичные
 * http(s)-адреса; loopback/private/link-local/multicast/unspecified —
 * запрещены и в виде IP-литерала, и по результату DNS-резолва.
 */

/** IPv4 private/reserved диапазоны (RFC1918, loopback, link-local, CGNAT…). */
function isPrivateV4(ip: string): boolean {
  const p = ip.split('.').map(Number)
  if (p.length !== 4 || p.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true
  const [a, b] = p
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64/10
    (a === 169 && b === 254) ||          // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // RFC1918
    (a === 192 && b === 168) ||          // RFC1918
    (a === 192 && b === 0) ||            // IETF protocol assignments
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    (a === 198 && b === 51) ||           // TEST-NET-2 (не приват, но служебный)
    (a === 203 && b === 0) ||            // TEST-NET-3
    a >= 224                            // multicast + reserved + broadcast
}

/** IPv6: loopback, link-local, unique-local, mapped IPv4. */
function isPrivateV6(ip: string): boolean {
  const s = ip.toLowerCase()
  if (s === '::' || s === '::1') return true
  // fe80::/10 link-local: первый хекстет в диапазоне 0xfe80–0xfebf
  const first = parseInt(s.split(':')[0] || '0', 16)
  if (first >= 0xfe80 && first <= 0xfebf) return true
  if (s.startsWith('fc') || s.startsWith('fd')) return true // fc00::/7 unique-local
  if (s.startsWith('ff')) return true   // multicast
  // IPv4-mapped ::ffff:a.b.c.d
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateV4(mapped[1])
  // hex-форма mapped: ::ffff:7f00:1
  const mappedHex = s.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16)
    const lo = parseInt(mappedHex[2], 16)
    return isPrivateV4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`)
  }
  return false
}

/** Один IP-адрес приватный? */
export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) return isPrivateV4(ip)
  if (v === 6) return isPrivateV6(ip)
  return true // не IP — считаем небезопасным
}

/**
 * Проверить URL на SSRF: схема http(s), хост — IP-литерал публичный
 * или домен, резолвящийся только в публичные адреса.
 * Бросает 400 при нарушении.
 */
export async function assertPublicHttpUrl(raw: string): Promise<URL> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    httpError(400, 'Некорректная ссылка')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    httpError(400, 'Разрешены только http(s)-ссылки')
  }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (!host) httpError(400, 'Некорректная ссылка')

  // IP-литерал — проверяем напрямую, DNS не нужен
  if (isIP(host)) {
    if (isPrivateIp(host)) httpError(400, 'Внутренние адреса запрещены')
    return url
  }

  // домен — резолвим и проверяем ВСЕ адреса (round-robin не должен проскочить)
  let addrs: { address: string }[]
  try {
    addrs = await lookup(host, { all: true, verbatim: true })
  } catch {
    httpError(400, 'Домен не резолвится')
  }
  if (!addrs.length) httpError(400, 'Домен не резолвится')
  for (const a of addrs) {
    if (isPrivateIp(a.address)) httpError(400, 'Внутренние адреса запрещены')
  }
  return url
}
