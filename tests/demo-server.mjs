/**
 * Минимальный статик-сервер для .output/public с SPA-fallback на index.html.
 * Демо — чистый клиент, API перехватывается в браузере.
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const root = new URL('../.output/public', import.meta.url).pathname
const port = Number(process.env.DEMO_PORT ?? 4898)
// DEMO_BASE — префикс baseURL сборки (GitHub Pages: /klassroom-public/)
const base = (process.env.DEMO_BASE ?? '').replace(/\/$/, '')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (base && pathname.startsWith(base)) pathname = pathname.slice(base.length) || '/'
    const file = normalize(join(root, pathname))
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return }

    let target = file
    try {
      if (!(await stat(target)).isFile()) target = join(root, 'index.html')
    } catch {
      target = join(root, 'index.html')
    }

    const body = await readFile(target)
    res.writeHead(200, { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(500); res.end()
  }
}).listen(port, () => console.log(`demo static on :${port}`))
