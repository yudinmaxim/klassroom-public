<script setup lang="ts">
/** Чипы-ссылки на файлы: первые 3 видны, остальные — за выпадашкой «… ещё N».
 *  Клик открывает модалку предпросмотра; href сохраняется для контекстного меню.
 *  Опциональный removeFile добавляет крестик удаления на чипы. */
import { FILE_DRAG_MIME } from '~/utils/file-ref'

const props = withDefaults(defineProps<{
  files: string[]
  hrefFor?: (name: string) => string
  removeFile?: (name: string) => void
  /** Чипы можно перетащить в md-редактор — вставится ссылка на файл. */
  draggable?: boolean
}>(), { hrefFor: undefined, removeFile: undefined, draggable: false })

const VISIBLE = 3
const visible = computed(() => props.files.slice(0, VISIBLE))
const hidden = computed(() => props.files.slice(VISIBLE))

// дропдаун «… ещё N» закрывается кликом вне его
const rootEl = ref<HTMLElement | null>(null)
function onDocClick(e: MouseEvent) {
  const d = rootEl.value?.querySelector('details[open]')
  if (d && !d.contains(e.target as Node)) d.removeAttribute('open')
}
onMounted(() => document.addEventListener('click', onDocClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))

// предпросмотр файла в модалке (с циклической навигацией по всему набору)
const previewFiles = computed(() => {
  const hf = props.hrefFor
  return hf ? props.files.map(n => ({ name: n, url: hf(n) })) : []
})
const { sel, open, nav, close, isOwner } = useFilePreview(() => previewFiles.value)

// ?file=<url> — deep-link и «Назад» открывают/закрывают предпросмотр.
// Срабатывает только у инстанса, чей список файлов содержит ссылку.
const fileModal = useRouteModal('file')
watch(fileModal.routeValue, (v) => {
  if (!v) {
    close()
    return
  }
  const f = previewFiles.value.find(f => f.url === v || f.name === v)
  if (f && sel.value?.url !== f.url) open(f)
}, { immediate: true })

function openPreview(name: string) {
  if (!props.hrefFor) return
  rootEl.value?.querySelector('details[open]')?.removeAttribute('open')
  const f = previewFiles.value.find(f => f.name === name)
  if (!f) return
  open(f)
  void fileModal.open(f.url)
}
function onChipClick(name: string, e: MouseEvent) {
  if (!props.hrefFor) return
  e.preventDefault()
  openPreview(name)
}

function onDragStart(name: string, e: DragEvent) {
  const dt = e.dataTransfer
  if (!dt) return
  dt.setData(FILE_DRAG_MIME, name)
  dt.setData('text/plain', name)
  dt.effectAllowed = 'copy'
}
</script>

<template>
  <div ref="rootEl" class="flex flex-wrap items-center gap-1-5 mt-2-5">
    <span v-for="n in visible" :key="n" class="relative inline-flex">
      <component
        :is="hrefFor ? 'a' : 'span'"
        class="inline-flex items-center gap-1-5 px-2-5 py-1 text-sm text-accent no-underline bg-card border border-line rounded-pill hover:border-accent"
        :href="hrefFor?.(n)"
        :draggable="draggable"
        @click="onChipClick(n, $event)"
        @dragstart="onDragStart(n, $event)"
      >
        <Icon name="lucide:paperclip" class="w-[13px] h-[13px] flex-none" />{{ n }}
      </component>
      <button
        v-if="removeFile"
        class="absolute -top-1-5 -right-1-5 w-4 h-4 p-0 grid place-items-center text-xs leading-none text-accent-ink bg-danger border-0 rounded-full cursor-pointer"
        :aria-label="`Удалить ${n}`"
        @click="removeFile(n)"
      >×</button>
    </span>
    <details v-if="hidden.length" class="relative">
      <summary class="inline-flex items-center gap-1-5 px-2-5 py-1 text-sm text-accent no-underline bg-card border border-line rounded-pill list-none cursor-pointer select-none [&::-webkit-details-marker]:hidden">… ещё {{ hidden.length }}</summary>
      <div class="absolute z-5 top-full left-0 mt-1 min-w-[200px] max-w-[340px] flex flex-col p-1-5 bg-card border border-line rounded-control shadow-[0_4px_14px_rgba(35,42,53,0.12)]">
        <div v-for="n in hidden" :key="n" class="flex items-center justify-between gap-2">
          <component
            :is="hrefFor ? 'a' : 'span'"
            class="flex-1 min-w-0 px-2 py-1-5 text-sm text-ink no-underline rounded-control wrap-anywhere hover:bg-bg-soft"
            :href="hrefFor?.(n)"
            :draggable="draggable"
            @click="onChipClick(n, $event)"
            @dragstart="onDragStart(n, $event)"
          >{{ n }}</component>
          <button
            v-if="removeFile"
            class="flex-none w-4 h-4 p-0 grid place-items-center text-xs leading-none text-accent-ink bg-danger border-0 rounded-full cursor-pointer"
            :aria-label="`Удалить ${n}`"
            @click="removeFile(n)"
          >×</button>
        </div>
      </div>
    </details>
    <FilePreviewModal
      :file="isOwner ? sel : null"
      :files="previewFiles"
      @close="fileModal.close"
      @nav="nav"
    />
  </div>
</template>
