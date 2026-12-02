/**
 * Slug из произвольного заголовка (в т.ч. с кириллицей): «Геометрия 9А» → `geometriya-9a`.
 * Гарантированно непустой: при пустом результате — `course-<random>`.
 * Изоморфный: используется и сервером, и демо-сборкой в браузере.
 */

const CYR: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch',
  ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  і: 'i', ї: 'yi', є: 'e', ґ: 'g',
}

export function slugify(title: string): string {
  const translit = [...title.toLowerCase()]
    .map((ch) => CYR[ch] ?? ch)
    .join('')

  const slug = translit
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')

  if (slug) return slug
  // crypto.getRandomValues — и в Node 19+, и в браузере (без node:crypto)
  const buf = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buf)
  return `course-${100 + (buf[0]! % 900)}`
}
