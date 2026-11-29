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
const previewIdx = ref(-1)
const previewFiles = computed(() => {
  const hf = props.hrefFor
  return hf ? props.files.map(n => ({ name: n, url: hf(n) })) : []
})
const previewFile = computed(() =>
  previewIdx.value >= 0 ? previewFiles.value[previewIdx.value] ?? null : null,
)
function openPreview(name: string) {
  if (!props.hrefFor) return
  rootEl.value?.querySelector('details[open]')?.removeAttribute('open')
  previewIdx.value = props.files.indexOf(name)
}
function navPreview(dir: number) {
  const len = previewFiles.value.length
  if (!len) return
  previewIdx.value = ((previewIdx.value + dir) % len + len) % len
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
  <div ref="rootEl" class="file-chips">
    <span v-for="n in visible" :key="n" class="file-chip-wrap">
      <component
        :is="hrefFor ? 'a' : 'span'"
        class="file-chip"
        :href="hrefFor?.(n)"
        :draggable="draggable"
        @click="onChipClick(n, $event)"
        @dragstart="onDragStart(n, $event)"
      >
        <Icon name="lucide:paperclip" />{{ n }}
      </component>
      <button
        v-if="removeFile"
        class="chip-x"
        :aria-label="`Удалить ${n}`"
        @click="removeFile(n)"
      >×</button>
    </span>
    <details v-if="hidden.length" class="files-more">
      <summary class="file-chip">… ещё {{ hidden.length }}</summary>
      <div class="files-more-list">
        <div v-for="n in hidden" :key="n" class="files-more-row">
          <component
            :is="hrefFor ? 'a' : 'span'"
            :href="hrefFor?.(n)"
            :draggable="draggable"
            @click="onChipClick(n, $event)"
            @dragstart="onDragStart(n, $event)"
          >{{ n }}</component>
          <button
            v-if="removeFile"
            class="chip-x"
            :aria-label="`Удалить ${n}`"
            @click="removeFile(n)"
          >×</button>
        </div>
      </div>
    </details>
    <FilePreviewModal
      :file="previewFile"
      :files="previewFiles"
      @close="previewIdx = -1"
      @nav="navPreview"
    />
  </div>
</template>

<style scoped>
.file-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1-5);
  margin-top: var(--space-2-5);
}
.file-chip-wrap { position: relative; display: inline-flex; }
.file-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1-5);
  padding: var(--space-1) var(--space-2-5);
  font-size: var(--text-sm);
  color: var(--accent);
  text-decoration: none;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
}
a.file-chip:hover { border-color: var(--accent); }
.file-chip svg { width: 13px; height: 13px; flex: none; }
.chip-x {
  position: absolute;
  top: -6px;
  right: -6px;
  width: 16px;
  height: 16px;
  padding: 0;
  display: grid;
  place-items: center;
  font-size: var(--text-xs);
  line-height: 1;
  color: var(--accent-ink);
  background: var(--danger);
  border: none;
  border-radius: 50%;
  cursor: pointer;
}
.files-more { position: relative; }
.files-more > summary {
  list-style: none;
  cursor: pointer;
  user-select: none;
}
.files-more > summary::-webkit-details-marker { display: none; }
.files-more-list {
  position: absolute;
  z-index: 5;
  top: calc(100% + 4px);
  left: 0;
  min-width: 200px;
  max-width: 340px;
  display: flex;
  flex-direction: column;
  padding: var(--space-1-5);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  box-shadow: 0 4px 14px rgba(35, 42, 53, 0.12);
}
.files-more-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.files-more-row > a,
.files-more-row > span {
  flex: 1;
  min-width: 0;
  padding: var(--space-1-5) var(--space-2);
  font-size: var(--text-sm);
  color: var(--ink);
  text-decoration: none;
  border-radius: var(--radius-control);
  overflow-wrap: anywhere;
}
a.files-more-row > a:hover { background: var(--bg-soft); }
.files-more-row .chip-x {
  position: static;
  flex: none;
}
</style>
