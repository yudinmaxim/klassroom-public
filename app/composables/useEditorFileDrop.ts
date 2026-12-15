import type { Ref } from 'vue'
import {
  FILE_DRAG_MIME,
  LINK_DRAG_MIME,
  attachmentMarkdown,
  linkMarkdown,
} from '~/utils/file-ref'

export interface MdEditorView {
  state: { selection: { main: { from: number, to: number } } }
  dispatch: (spec: {
    changes?: { from: number, to: number, insert: string }
    selection?: { anchor: number, head?: number }
    scrollIntoView?: boolean
  }) => void
  focus: () => void
}

export interface MdEditorExpose {
  /** CodeMirror view — для вставки текста и поиска/выделения мест. */
  getEditorView?: () => MdEditorView | undefined
}

export interface EditorDropOptions {
  /**
   * Файлы, брошенные из ОС на редактор. Должен загрузить их (вернуть
   * имена успешно добавленных) — композабл вставит markdown-ссылки.
   */
  onOsFiles?: (files: File[]) => Promise<string[]>
}

/** Событие дропа markdown на редактор из touch-перетаскивания (без HTML5 DnD). */
export const MD_DROP_EVENT = 'klassroom-md-drop'
export interface MdDropDetail { markdown: string }

/**
 * Вставка markdown в позицию курсора MdEditor. md-editor-v3 не экспонирует
 * insert — работаем через CodeMirror view: changes обновляют модель
 * редактора (v-model), selection ставит курсор после вставленного текста.
 */
export function insertMarkdown(editor: MdEditorExpose | null | undefined, md: string) {
  const view = editor?.getEditorView?.()
  if (!view) return
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: { from, to, insert: md },
    selection: { anchor: from + md.length },
    scrollIntoView: true,
  })
  view.focus()
}

/**
 * Дроп на MdEditor:
 * - чип вложения (FILE_DRAG_MIME) → `![имя](имя)` / `[имя](имя)`;
 * - чип ссылки (LINK_DRAG_MIME) → `[title](url)`;
 * - файлы ОС → onOsFiles, затем markdown-ссылки на загруженные имена.
 * Чужие drag-and-drop не перехватываются.
 */
export function useEditorFileDrop(
  editor: Ref<MdEditorExpose | null | undefined>,
  files: () => string[],
  opts?: EditorDropOptions,
) {
  const dragOver = ref(false)

  const accepts = (types: readonly string[]) =>
    types.includes(FILE_DRAG_MIME)
    || types.includes(LINK_DRAG_MIME)
    || (!!opts?.onOsFiles && types.includes('Files'))

  function onDragOver(e: DragEvent) {
    if (!e.dataTransfer || !accepts(e.dataTransfer.types)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    dragOver.value = true
  }

  function onDragLeave(e: DragEvent) {
    const next = e.relatedTarget
    if (next instanceof Node && (e.currentTarget as HTMLElement).contains(next)) return
    dragOver.value = false
  }

  async function onDrop(e: DragEvent) {
    dragOver.value = false
    const dt = e.dataTransfer
    if (!dt) return

    if (dt.types.includes(LINK_DRAG_MIME)) {
      const raw = dt.getData(LINK_DRAG_MIME)
      try {
        const link = JSON.parse(raw) as { title?: string, url?: string }
        if (link.url) {
          e.preventDefault()
          insertMarkdown(editor.value, linkMarkdown(link.title ?? '', link.url ?? ''))
        }
      } catch { /* битый payload — игнорируем */ }
      return
    }

    if (dt.types.includes(FILE_DRAG_MIME)) {
      const name = dt.getData(FILE_DRAG_MIME) || dt.getData('text/plain')
      if (name && files().includes(name)) {
        e.preventDefault()
        insertMarkdown(editor.value, attachmentMarkdown(name))
      }
      return
    }

    if (opts?.onOsFiles && dt.files?.length) {
      e.preventDefault()
      const names = await opts.onOsFiles([...dt.files])
      for (const name of names) {
        insertMarkdown(editor.value, attachmentMarkdown(name))
      }
    }
  }

  return { dragOver, onDragover: onDragOver, onDragleave: onDragLeave, onDrop }
}
