<script setup lang="ts">
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { insertMarkdown, useEditorFileDrop, type MdEditorExpose } from '~/composables/useEditorFileDrop'
import { attachmentMarkdown, uniqueFiles } from '~/utils/file-ref'
import { useMediaQuery } from '~/composables/useMediaQuery'

/**
 * Единый markdown-редактор приложения (md-editor-v3): тулбар, мобильный
 * режим (одна кнопка previewOnly), drag-and-drop чипов/файлов.
 *
 * Мобильный: кнопка «previewOnly» первой в тулбаре заменяет всю область
 * редактора на предпросмотр; «preview» (сплит) убран, превью выключено.
 * Десктоп: split-превью и обычный тулбар. :key ремонтирует редактор при
 * резолве media-query после гидратации (пропсы md-editor читаются раз).
 */
const props = withDefaults(defineProps<{
  /** Уникальный id редактора (aria). По умолчанию генерируется. */
  id?: string
  /** Имена вложений — их чипы можно перетаскивать в текст. */
  attachments?: string[]
  /** Загрузка файлов, брошенных из ОС; возвращает имена для вставки в текст. */
  onOsFiles?: (files: File[]) => Promise<string[]>
  /** URL вложения по имени — чтобы картинки из вложений открывались в предпросмотре. */
  attachmentUrl?: (name: string) => string
  /** Компактная обёртка (md-editor-wrap.sm) — для ответов/комментариев. */
  compact?: boolean
}>(), {
  id: undefined,
  attachments: () => [],
  onOsFiles: undefined,
  attachmentUrl: undefined,
  compact: false,
})

const model = defineModel<string>({ required: true })
const editorId = props.id ?? `md-editor-${useId()}`

const editor = ref<MdEditorExpose | null>(null)
const drop = useEditorFileDrop(editor, () => props.attachments, { onOsFiles: props.onOsFiles })

/**
 * Картинки из буфера обмена или диалога загрузки изображения: грузим их
 * через onOsFiles и вставляем markdown-ссылку. callback (диалог библиотеки)
 * получает имена загруженных файлов для своей вставки.
 */
const uploadError = ref('')
async function onUploadImg(files: File[], callback?: (urls: string[]) => void) {
  uploadError.value = ''
  if (!files?.length) return
  if (!props.onOsFiles) {
    uploadError.value = 'Загрузка файлов здесь недоступна.'
    return
  }
  try {
    // повторная вставка из буфера приходит с тем же именем (image.png) —
    // нумеруем, иначе сервер отвечает «файл уже приложен»
    const names = await props.onOsFiles(uniqueFiles(files, props.attachments))
    if (!names.length) {
      if (!uploadError.value) uploadError.value = 'Не удалось загрузить файл.'
      return
    }
    if (callback) {
      callback(names)
      return
    }
    for (const name of names) {
      const md = attachmentMarkdown(name)
      // редактор мог быть в режиме предпросмотра без CodeMirror — дописываем в модель
      if (!insertMarkdown(editor.value, md)) {
        model.value += `${model.value ? '\n' : ''}${md}`
      }
    }
  } catch {
    uploadError.value = 'Не удалось загрузить файл.'
  }
}

/**
 * Предпросмотр рисует markdown на клиенте, поэтому относительное имя
 * вложения (`![](файл.png)`) надо превратить в URL API: внешние ссылки,
 * абсолютные пути и data-URL не трогаем.
 */
function transformImgUrl(url: string): string {
  if (!props.attachmentUrl) return url
  if (/^([a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(url)) return url
  // markdown-it кодирует пробелы и т.п. в src — возвращаем исходное имя файла
  let name = url
  try { name = decodeURIComponent(url) } catch { /* оставляем как есть */ }
  return props.attachmentUrl(name)
}

/**
 * Пост-обработка HTML предпросмотра (sanitize-хук md-editor-v3): картинки
 * вложений (`![](имя.png)`) получают реальный URL API. Правило рендера
 * переопределять нельзя — плагины библиотеки перетирают его после конфига.
 */
function sanitizePreview(html: string): string {
  if (!props.attachmentUrl) return html
  return html.replace(
    /(<img\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi,
    (_m, pre: string, src: string, post: string) => `${pre}${transformImgUrl(src)}${post}`,
  )
}

const isMobile = useMediaQuery('(max-width: 640px)')
const toolbars = computed(() =>
  isMobile.value
    ? ['previewOnly' as const, ...MD_TOOLBARS.filter(t => t !== 'preview')]
    : MD_TOOLBARS,
)

/** Выделить место в тексте (для подсветки ссылки на файл из LinksField). */
function highlight(index: number, length: number) {
  const view = editor.value?.getEditorView?.()
  if (!view) return
  view.dispatch({ selection: { anchor: index, head: index + length }, scrollIntoView: true })
  view.focus()
}
defineExpose({ highlight })
</script>

<template>
  <div
    class="md-editor-wrap"
    :class="{ sm: compact }"
    @dragover="drop.onDragover"
    @dragleave="drop.onDragleave"
    @drop="drop.onDrop"
  >
    <MdEditor
      :id="editorId"
      :key="isMobile ? 'mobile' : 'desktop'"
      ref="editor"
      v-model="model"
      language="en-US"
      :toolbars="toolbars"
      :preview="!isMobile"
      :on-upload-img="onUploadImg"
      :transform-img-url="transformImgUrl"
      :sanitize="sanitizePreview"
    />
    <p v-if="uploadError" class="error mt-1">{{ uploadError }}</p>
  </div>
</template>
