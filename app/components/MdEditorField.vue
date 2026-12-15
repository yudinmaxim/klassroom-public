<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import {
  MD_DROP_EVENT,
  insertMarkdown,
  useEditorFileDrop,
  type MdDropDetail,
  type MdEditorExpose,
} from '~/composables/useEditorFileDrop'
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
  /** Компактная обёртка (md-editor-wrap.sm) — для ответов/комментариев. */
  compact?: boolean
}>(), {
  id: undefined,
  attachments: () => [],
  onOsFiles: undefined,
  compact: false,
})

const model = defineModel<string>({ required: true })
const editorId = props.id ?? `md-editor-${useId()}`

const rootEl = ref<HTMLElement | null>(null)
const editor = ref<MdEditorExpose | null>(null)
const drop = useEditorFileDrop(editor, () => props.attachments, { onOsFiles: props.onOsFiles })

/** Touch-дроп из LinksField/чипов: вставляем markdown в позицию курсора. */
function onTouchDrop(e: Event) {
  const markdown = (e as CustomEvent<MdDropDetail>).detail?.markdown
  if (markdown) insertMarkdown(editor.value, markdown)
}
onMounted(() => rootEl.value?.addEventListener(MD_DROP_EVENT, onTouchDrop))
onBeforeUnmount(() => rootEl.value?.removeEventListener(MD_DROP_EVENT, onTouchDrop))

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
    ref="rootEl"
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
    />
  </div>
</template>
