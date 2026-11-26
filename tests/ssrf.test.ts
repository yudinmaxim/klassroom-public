import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPrivateIp, assertPublicHttpUrl } from '../server/lib/ssrf'

/**
 * SSRF-защита link-title: приватные/loopback/metadata адреса запрещены
 * и как IP-литералы, и по DNS-резолву; редиректы проверяются по хопам.
 */

test('ssrf: приватные IPv4-диапазоны распознаются', () => {
  const privateIps = [
    '127.0.0.1', '127.1.2.3', '10.0.0.5', '10.255.255.255',
    '172.16.0.1', '172.31.255.254', '192.168.1.1', '192.168.0.0',
    '169.254.169.254', // cloud metadata
    '169.254.0.1',
    '100.64.0.1', '100.127.255.254', // CGNAT
    '0.0.0.0', '224.0.0.1', '240.0.0.1', '255.255.255.255',
    '192.0.0.1', '198.18.0.1', '198.19.255.1',
  ]
  for (const ip of privateIps) assert.ok(isPrivateIp(ip), `${ip} должен быть приватным`)

  const publicIps = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.15.0.1', '172.32.0.1', '11.0.0.1', '100.63.0.1', '100.128.0.1', '192.167.0.1']
  for (const ip of publicIps) assert.ok(!isPrivateIp(ip), `${ip} не должен быть приватным`)
})

test('ssrf: приватные IPv6-диапазоны распознаются', () => {
  const privateIps = [
    '::1', '::', 'fe80::1', 'febf::1', 'fc00::1', 'fd12::1', 'ff02::1',
    '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '::ffff:a00:1',
  ]
  for (const ip of privateIps) assert.ok(isPrivateIp(ip), `${ip} должен быть приватным`)
  const publicIps = ['2606:4700:4700::1111', '2001:4860:4860::8888']
  for (const ip of publicIps) assert.ok(!isPrivateIp(ip), `${ip} не должен быть приватным`)
})

test('ssrf: assertPublicHttpUrl — схемы и IP-литералы', async () => {
  // не-http схемы
  for (const u of ['file:///etc/passwd', 'ftp://x.com', 'gopher://x', 'javascript:alert(1)']) {
    await assert.rejects(assertPublicHttpUrl(u), /http/, u)
  }
  // приватные IP-литералы — отказ до соединения
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://[::1]/', 'http://169.254.169.254/latest', 'http://10.0.0.1/', 'http://192.168.0.1/']) {
    await assert.rejects(assertPublicHttpUrl(u), /Внутренние|запрещены/i, u)
  }
  // публичный IP-литерал проходит
  await assert.doesNotReject(assertPublicHttpUrl('http://8.8.8.8/'))
})

test('ssrf: домены с приватным DNS-резолвом отклоняются', async () => {
  // localhost резолвится в 127.0.0.1 — DNS-ветка
  await assert.rejects(assertPublicHttpUrl('http://localhost:9999/x'), /Внутренние|запрещены/i)
  // домен, резолвящийся в приватный адрес (nip.io-стиль не нужен — localhost достаточно)
  await assert.rejects(assertPublicHttpUrl('http://lvh.me/'), /Внутренние|запрещены|резолвится/i)
})
