/**
 * Drag-and-drop ссылок на вложения и внешние ссылки в markdown-редактор.
 * Чипы FileChips кладут имя файла в dataTransfer (FILE_DRAG_MIME),
 * строки LinksField — JSON ссылки (LINK_DRAG_MIME); дроп-обработчик
 * оборачивает payload в markdown и вставляет через MdEditor.insert
 * (в позицию курсора).
 */
import { normalizeExternalUrl } from '#shared/url'

export const FILE_DRAG_MIME = 'application/x-klassroom-file'
export const LINK_DRAG_MIME = 'application/x-klassroom-link'

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'])

/**
 * Уникальное имя среди existing: `image.png` → `image-2.png`, `image-3.png`…
 * Нужно для вставки из буфера: ОС всегда отдаёт одно и то же имя (image.png),
 * и повторная вставка падала на «файл уже приложен».
 */
export function uniqueFileName(name: string, existing: Iterable<string>): string {
  const taken = new Set(existing)
  if (!taken.has(name)) return name
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}${ext}`
    if (!taken.has(candidate)) return candidate
  }
}

/** Копия File с другим именем (вставка/дроп с одинаковыми именами). */
export function renameFile(file: File, name: string): File {
  return new File([file], name, { type: file.type, lastModified: file.lastModified })
}

/** Пронумеровать файлы, чтобы имена не пересекались с existing и между собой. */
export function uniqueFiles(files: File[], existing: Iterable<string>): File[] {
  const taken = new Set(existing)
  return files.map((f) => {
    const name = uniqueFileName(f.name, taken)
    taken.add(name)
    return name === f.name ? f : renameFile(f, name)
  })
}

export function isImageFileName(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return IMAGE_EXT.has(ext)
}

/** `![name](name)` для картинок, `[name](name)` для остальных файлов. */
export function attachmentMarkdown(name: string): string {
  return isImageFileName(name) ? `![${name}](${name})` : `[${name}](${name})`
}

function mdEscape(s: string): string {
  return s.replace(/[[\]]/g, '\\$&').replace(/\s+/g, ' ').trim()
}

/** `[title](url)` для внешней ссылки; title может быть пустым → домен. */
export function linkMarkdown(title: string, url: string): string {
  const t = mdEscape(title) || url
  return `[${t}](${url})`
}

export interface MdLinkRef { title: string, url: string }

/**
 * Внешние http(s)-ссылки из markdown-текста (картинки ![] не считаем).
 * Возвращает текст ссылки и URL — для синхронизации в блок «Ссылки».
 */
export function extractExternalLinks(content: string): MdLinkRef[] {
  const out: MdLinkRef[] = []
  const re = /(?<!!)\[([^\]]*)\]\(\s*(https?:\/\/[^\s)]+)[^)]*\)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) {
    out.push({ title: m[1].trim(), url: m[2] })
  }
  return out
}

export interface TextMatch { index: number, length: number }

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Вхождения markdown-ссылки на файл `name` в тексте:
 * `[текст](name)`, `![alt](name)`, с title и в обёртке `<>`.
 * Учитывает и URL-encoded вариант имени.
 */
export function attachmentRefMatches(content: string, name: string): TextMatch[] {
  if (!name) return []
  const variants = [...new Set([name, encodeURIComponent(name)])]
    .map(escapeRegExp).join('|')
  const re = new RegExp(`!?\\[[^\\]]*\\]\\(\\s*<?(?:${variants})>?(?:\\s+["'][^"']*["'])?\\s*\\)`, 'g')
  const out: TextMatch[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) out.push({ index: m.index, length: m[0].length })
  return out
}

/**
 * Вхождения markdown-ссылки на внешний `url` в тексте — для блокировки
 * удаления ссылки, которая используется в статье. Сравнение по
 * нормализованному URL (scheme не важен), регистр пути учитывается.
 */
export function externalLinkRefMatches(content: string, url: string): TextMatch[] {
  const target = normalizeExternalUrl(url.trim())
  if (!target) return []
  const re = /!?\[[^\]]*\]\(\s*(https?:\/\/[^\s)]+)[^)]*\)/gi
  const out: TextMatch[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) {
    if (normalizeExternalUrl(m[1]) === target) {
      out.push({ index: m.index, length: m[0].length })
    }
  }
  return out
}
