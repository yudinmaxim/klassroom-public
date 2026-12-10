import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseDocument, isMap, isScalar } from 'yaml'
import type { Plugin, ViteDevServer } from 'vite'

type TypographyDef = { fontSize?: string; fontFamily?: string; lineHeight?: string | number }
type DesignTokens = {
  colors?: [string, string][]
  typography?: [string, TypographyDef][]
  rounded?: [string, string | number][]
  spacing?: [string, string | number][]
}

// DESIGN.md names -> legacy CSS var names used across existing styles.
const COLOR_MAP: Record<string, string> = {
  primary: 'accent',
  'accent-bright': 'accent-bright',
  background: 'bg',
  'background-soft': 'bg-soft',
  surface: 'card',
  sidebar: 'sidebar-bg',
  'auth-bg': 'auth-bg',
  text: 'ink',
  'text-muted': 'muted',
  border: 'line',
  'on-primary': 'accent-ink',
  warning: 'warn',
  'warning-text': 'warn-ink',
  danger: 'danger',
  success: 'ok',
}

function extractFrontmatter(src: string): string {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!m?.[1]) throw new Error('DESIGN.md: YAML frontmatter not found')
  return m[1]
}

function readStringMap(node: unknown): [string, string][] {
  if (!isMap(node)) return []
  const out: [string, string][] = []
  for (const pair of node.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key)
    const value = isScalar(pair.value) ? String(pair.value.value) : String(pair.value)
    out.push([key, value])
  }
  return out
}

function readTypography(node: unknown): [string, TypographyDef][] {
  if (!isMap(node)) return []
  const out: [string, TypographyDef][] = []
  for (const pair of node.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key)
    const def: TypographyDef = {}
    if (isMap(pair.value)) {
      for (const p of pair.value.items) {
        const k = isScalar(p.key) ? String(p.key.value) : String(p.key)
        const v = isScalar(p.value) ? p.value.value : undefined
        if (k === 'fontSize' && v !== undefined) def.fontSize = String(v)
        else if (k === 'fontFamily' && v !== undefined) def.fontFamily = String(v)
        else if (k === 'lineHeight' && (typeof v === 'string' || typeof v === 'number')) def.lineHeight = v
      }
    }
    out.push([key, def])
  }
  return out
}

function readRawMap(node: unknown): [string, string | number][] {
  if (!isMap(node)) return []
  const out: [string, string | number][] = []
  for (const pair of node.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key)
    const value = isScalar(pair.value) ? (pair.value.value as string | number) : String(pair.value)
    out.push([key, value])
  }
  return out
}

function parseTokens(frontmatter: string): DesignTokens {
  const doc = parseDocument(frontmatter)
  const root = doc.contents
  if (!isMap(root)) return {}
  const get = (name: string) => {
    for (const pair of root.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : ''
      if (key === name) return pair.value
    }
    return undefined
  }
  return {
    colors: readStringMap(get('colors')),
    typography: readTypography(get('typography')),
    rounded: readRawMap(get('rounded')),
    spacing: readRawMap(get('spacing')),
  }
}

function buildCss(tokens: DesignTokens): string {
  const lines: string[] = []
  lines.push('/* AUTO-GENERATED from DESIGN.md by build/design-tokens.ts. Do not edit manually. */')
  lines.push('')

  const colors = tokens.colors ?? []
  const rounded = tokens.rounded ?? []
  const spacing = tokens.spacing ?? []
  const typography = tokens.typography ?? []

  // 1) Legacy :root variables (keep existing CSS working)
  lines.push(':root {')
  lines.push('  /* colors */')
  for (const [name, value] of colors) {
    const legacy = COLOR_MAP[name] ?? name
    lines.push(`  --${legacy}: ${String(value).trim()};`)
  }
  const hasPrimary = colors.some(([n]) => n === 'primary')
  const hasBorder = colors.some(([n]) => n === 'border')
  if (hasPrimary) {
    lines.push('  --accent-soft: color-mix(in srgb, var(--accent) 10%, transparent);')
  }
  if (hasBorder) {
    lines.push('  --border: var(--line);')
  }

  lines.push('')
  lines.push('  /* radius */')
  for (const [name, value] of rounded) {
    lines.push(`  --radius-${name}: ${String(value)};`)
  }

  lines.push('')
  lines.push('  /* spacing */')
  for (const [name, value] of spacing) {
    lines.push(`  --space-${name}: ${String(value)};`)
  }

  lines.push('')
  lines.push('  /* typography */')
  const fontFamilies = new Set<string>()
  for (const [name, def] of typography) {
    if (def?.fontSize) lines.push(`  --text-${name}: ${def.fontSize};`)
    if (def?.fontFamily) fontFamilies.add(def.fontFamily)
    if (def?.lineHeight !== undefined) lines.push(`  --leading-${name}: ${def.lineHeight};`)
  }
  const fontFamily = [...fontFamilies][0]
  if (fontFamily) {
    lines.push(`  --font-sans: ${fontFamily};`)
  }
  lines.push('}')
  lines.push('')

  // 2) Tailwind v4 theme mapping (utilities read these tokens).
  // @theme inline: utilities resolve to our existing CSS vars (no duplicate value source).
  lines.push('@theme inline {')
  lines.push('  /* colors -> bg-*, text-*, border-* utilities */')
  const emittedColor = new Set<string>()
  for (const [name] of colors) {
    const legacy = COLOR_MAP[name] ?? name
    if (emittedColor.has(legacy)) continue
    emittedColor.add(legacy)
    lines.push(`  --color-${legacy}: var(--${legacy});`)
  }
  // semantic aliases
  if (!emittedColor.has('line')) lines.push('  --color-line: var(--line);')
  lines.push('  --color-border: var(--border);')
  // accent-soft объявлен только в :root (производный от accent) —
  // без него не генерируются утилиты bg-/text-/border-accent-soft.
  if (hasPrimary) lines.push('  --color-accent-soft: var(--accent-soft);')

  lines.push('')
  lines.push('  /* radius -> rounded-* utilities */')
  // radius уже объявлены в :root как --radius-*, но утилиты TW требуют
  // --radius-<имя> именно в @theme (или в cascade-режиме в :root).
  // Для безопасности — продублируем значения напрямую.
  for (const [name, value] of rounded) {
    lines.push(`  --radius-${name}: ${String(value)};`)
  }

  lines.push('')
  lines.push('  /* spacing -> p-*, m-*, gap-*, w-*, h-* utilities (TW v4 namespace: --spacing-*) */')
  for (const [name, value] of spacing) {
    lines.push(`  --spacing-${name}: ${String(value)};`)
  }

  lines.push('')
  lines.push('  /* typography -> text-* utilities */')
  for (const [name, def] of typography) {
    if (!def?.fontSize) continue
    lines.push(`  --text-${name}: ${def.fontSize};`)
    // TW v4 читает парную line-height из --text-<name>--line-height.
    // Без неё утилита text-<name> подставит дефолт TW, а не значение из DESIGN.md.
    if (def.lineHeight !== undefined) {
      lines.push(`  --text-${name}--line-height: ${def.lineHeight};`)
    }
  }
  if (fontFamily) lines.push(`  --font-sans: ${fontFamily};`)
  lines.push('}')
  lines.push('')

  return lines.join('\n')
}

function findUp(name: string, from: string): string {
  let dir = from
  for (let i = 0; i < 5; i++) {
    const candidate = resolve(dir, name)
    if (existsSync(candidate)) return candidate
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return resolve(from, name)
}

export function generateDesignTokens(opts?: { designPath?: string; outPath?: string; root?: string }) {
  const root = opts?.root ?? process.cwd()
  const designPath = opts?.designPath ?? findUp('DESIGN.md', root)
  const outPath = opts?.outPath ?? resolve(dirname(designPath), 'app/assets/css/tokens.css')
  const src = readFileSync(designPath, 'utf8')
  const fm = extractFrontmatter(src)
  const tokens = parseTokens(fm)
  const css = buildCss(tokens)
  mkdirSync(dirname(outPath), { recursive: true })
  const prev = existsSync(outPath) ? readFileSync(outPath, 'utf8') : ''
  if (prev !== css) {
    writeFileSync(outPath, css, 'utf8')
    return { changed: true, outPath, css }
  }
  return { changed: false, outPath, css }
}

export function designTokensPlugin(opts?: {
  designPath?: string
  outPath?: string
}): Plugin {
  let root = process.cwd()
  let designPath = ''
  let outPath = ''

  function resolvePaths() {
    designPath = opts?.designPath ?? findUp('DESIGN.md', root)
    outPath = opts?.outPath ?? resolve(dirname(designPath), 'app/assets/css/tokens.css')
  }

  function run() {
    resolvePaths()
    return generateDesignTokens({ designPath, outPath, root })
  }

  return {
    name: 'klassroom-design-tokens',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
      run()
    },
    configureServer(server: ViteDevServer) {
      resolvePaths()
      server.watcher.add(designPath)
      const onChange = (file: string) => {
        if (resolve(file) !== designPath) return
        try {
          const res = run()
          if (res.changed) {
            const mods = server.moduleGraph.getModulesByFile(outPath)
            if (mods && mods.size > 0) {
              for (const m of mods) server.moduleGraph.invalidateModule(m)
            }
            server.ws.send({ type: 'full-reload', path: '*' })
          }
        } catch (e) {
          server.config.logger.error(`[design-tokens] ${String(e)}`)
        }
      }
      server.watcher.on('change', onChange)
      server.watcher.on('add', onChange)
    },
    buildStart() {
      run()
    },
  }
}

export default designTokensPlugin
