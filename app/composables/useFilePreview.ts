import { computed, ref } from 'vue'

export interface PreviewFile { name: string, url: string }

/**
 * Состояние модалки предпросмотра файла — ОДНО на приложение
 * (кнопки в разных MdBody/FileChips не должны плодить модалки).
 * `sel` — открытый файл, `owner` — инстанс, чей FilePreviewModal его
 * показывает (у него и список файлов для навигации ←/→).
 */
const sel = ref<PreviewFile | null>(null)
const owner = ref<symbol | null>(null)
const filesOf = ref<(() => PreviewFile[]) | null>(null)

export function useFilePreview(getFiles: () => PreviewFile[]) {
  const self = Symbol('file-preview')
  const isOwner = computed(() => owner.value === self)

  const idx = computed(() => {
    if (!sel.value) return -1
    return (filesOf.value?.() ?? getFiles()).findIndex(f => f.url === sel.value?.url)
  })

  function open(f: PreviewFile) {
    sel.value = f
    owner.value = self
    filesOf.value = getFiles
  }

  function nav(dir: number) {
    const list = filesOf.value?.() ?? getFiles()
    const i = idx.value
    if (list.length < 2 || i < 0) return
    sel.value = list[(i + dir + list.length) % list.length] ?? null
  }

  function close() {
    sel.value = null
    owner.value = null
    filesOf.value = null
  }

  return { sel, idx, open, nav, close, isOwner }
}
