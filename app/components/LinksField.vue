<script setup lang="ts">
import type { ExternalLink } from '#shared/types'
import { normalizeExternalUrl, isHttpUrl } from '#shared/url'
import { LINK_DRAG_MIME, externalLinkRefMatches, linkMarkdown } from '~/utils/file-ref'
import { MD_DROP_EVENT, type MdDropDetail } from '~/composables/useEditorFileDrop'
import { useTouchDrag } from '~/composables/useTouchDrag'
import { useMediaQuery } from '~/composables/useMediaQuery'

/**
 * Редактор блока «Ссылки»: строки «название + URL», добавление/удаление.
 * v-model — массив ExternalLink; пустые строки отфильтровывает родитель
 * при сохранении (или validate()).
 * Enter в поле URL при пустом названии — подтягивает <title>/og:title
 * страницы через /api/link-title.
 */
const props = withDefaults(defineProps<{
  modelValue: ExternalLink[]
  /** Markdown-текст статьи — для блокировки удаления используемых ссылок. */
  content?: string
  /** Выделить место в редакторе при блокировке удаления (index, length). */
  highlight?: (index: number, length: number) => void
}>(), { content: undefined, highlight: undefined })
const emit = defineEmits<{ 'update:modelValue': [links: ExternalLink[]] }>()

const blockError = ref('')
const blockIndex = ref<number | null>(null)

const rootEl = ref<HTMLElement | null>(null)

async function add() {
  blockError.value = ''
  blockIndex.value = null
  emit('update:modelValue', [...props.modelValue, { title: '', url: '' }])
  await nextTick()
  // даём браузеру кадр на layout, затем скроллим и фокусируем новое поле
  await new Promise(r => requestAnimationFrame(r))
  const items = rootEl.value?.querySelectorAll<HTMLElement>('[data-link-row]')
  const last = items?.[items.length - 1]
  const input = last?.querySelector<HTMLInputElement>('input')
  // block: 'center' — прокручиваем даже если строка частично видна
  input?.scrollIntoView({ block: 'center' })
  input?.focus({ preventScroll: true })
}
function remove(i: number) {
  const l = props.modelValue[i]
  // ссылка используется в тексте — не даём удалить «молча», показываем место
  if (l?.url && props.content) {
    const refs = externalLinkRefMatches(props.content, l.url)
    if (refs.length) {
      blockError.value = `Ссылка «${l.title || l.url}» используется в тексте (${refs.length} раз). Сначала уберите её из текста.`
      blockIndex.value = i
      props.highlight?.(refs[0].index, refs[0].length)
      return
    }
  }
  blockError.value = ''
  blockIndex.value = null
  emit('update:modelValue', props.modelValue.filter((_, idx) => idx !== i))
}
function set(i: number, patch: Partial<ExternalLink>) {
  blockError.value = ''
  blockIndex.value = null
  emit('update:modelValue', props.modelValue.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
}

/** Подставляем https:// домену без схемы — на blur/Enter и при сохранении. */
function normalize(i: number) {
  const l = props.modelValue[i]
  if (!l) return
  const url = normalizeExternalUrl(l.url)
  if (url !== l.url) set(i, { url })
}

const fetching = ref<number | null>(null)

async function fetchTitle(i: number, force = false) {
  const l = props.modelValue[i]
  if (!l || (!force && l.title.trim()) || fetching.value !== null) return
  const url = normalizeExternalUrl(l.url)
  if (url !== l.url) set(i, { url })
  if (!isHttpUrl(url)) return
  fetching.value = i
  try {
    const r = await $fetch<{ title: string }>('/api/link-title', { query: { url } })
    if (r.title) set(i, { title: r.title.slice(0, 120) })
  } catch { /* страница недоступна — оставляем название как есть */ }
  finally { fetching.value = null }
}

function onUrlKeydown(i: number, e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    void fetchTitle(i)
  }
}

/** Перетаскивание строки в md-редактор → вставка `[title](url)`. */
function onDragStart(i: number, e: DragEvent) {
  const l = props.modelValue[i]
  if (!l?.url) { e.preventDefault(); return }
  const url = normalizeExternalUrl(l.url)
  e.dataTransfer?.setData(LINK_DRAG_MIME, JSON.stringify({ title: l.title, url }))
  e.dataTransfer?.setData('text/plain', url)
  e.dataTransfer?.setData('text/uri-list', url)
}

// На тач-экранах HTML5 DnD не стартует — ведём перетаскивание Pointer Events.
const isCoarse = useMediaQuery('(pointer: coarse)')
const { onPointerDown } = useTouchDrag({
  onDrop: (target, markdown) => {
    target.dispatchEvent(new CustomEvent<MdDropDetail>(MD_DROP_EVENT, {
      detail: { markdown },
      bubbles: true,
    }))
  },
})
function onGripPointerDown(i: number, e: PointerEvent) {
  const l = props.modelValue[i]
  if (!l?.url) return
  const url = normalizeExternalUrl(l.url)
  if (!isHttpUrl(url)) return
  onPointerDown(e, {
    label: l.title.trim() || url,
    data: linkMarkdown(l.title, url),
  })
}

/** Валидные ссылки для сохранения: оба поля заполнены, url — http(s). */
function validLinks(): ExternalLink[] {
  return props.modelValue
    .map(l => ({ title: l.title.trim(), url: normalizeExternalUrl(l.url) }))
    .filter(l => l.title && isHttpUrl(l.url))
}
defineExpose({ validLinks })
</script>

<template>
  <div ref="rootEl" class="flex flex-col gap-2">
    <details class="hint">
      <summary>Как работать со ссылками</summary>
      <p class="muted mb-0-5 mt-1-5 text-xs leading-[1.45]">
        Внешние источники: видео, статьи, тренажёры. Enter в поле адреса подтянет
        название страницы, а за ручку ссылку можно перетащить в текст — вставится
        markdown-ссылка. Ссылки из текста попадают сюда автоматически при сохранении.
        Ссылку, которая есть в тексте, удалить нельзя — сначала уберите её оттуда.
      </p>
    </details>
    <div
      v-for="(l, i) in modelValue"
      :key="i"
      class="flex flex-col gap-1"
      data-link-row
    >
    <div class="flex gap-2 items-center max-sm:flex-wrap">
      <span
        class="link-grip flex-none w-[18px] grid place-items-center text-muted cursor-grab active:cursor-grabbing hover:text-accent"
        :draggable="!isCoarse"
        title="Перетащите в текст — вставится markdown-ссылка"
        @dragstart="onDragStart(i, $event)"
        @pointerdown="onGripPointerDown(i, $event)"
      >
        <Icon name="lucide:grip-vertical" class="w-3-5 h-3-5" />
      </span>
      <div class="link-title">
        <input
          :value="l.title"
          class="w-full pr-8"
          placeholder="Название (например, видеоурок)"
          maxlength="120"
          @input="set(i, { title: ($event.target as HTMLInputElement).value })"
        >
        <button
          class="absolute right-[6px] top-2 w-6 h-6 grid place-items-center p-0 border-0 rounded-control bg-transparent text-muted cursor-pointer hover:text-accent hover:bg-bg-soft disabled:opacity-35 disabled:cursor-default"
          :class="{ 'animate-spin': fetching === i }"
          :disabled="fetching !== null || !isHttpUrl(normalizeExternalUrl(l.url))"
          aria-label="Подтянуть название страницы"
          title="Подтянуть название страницы"
          @click="fetchTitle(i, true)"
        >
          <Icon name="lucide:refresh-cw" class="w-3-5 h-3-5" />
        </button>
      </div>
      <input
        :value="l.url"
        class="link-url"
        :class="{ 'opacity-60': fetching === i }"
        placeholder="example.com или https://…"
        maxlength="2000"
        @input="set(i, { url: ($event.target as HTMLInputElement).value })"
        @blur="normalize(i)"
        @keydown="onUrlKeydown(i, $event)"
      >
      <button
        class="icon-btn danger"
        :aria-label="`Удалить ссылку ${i + 1}`"
        @click="remove(i)"
      >
        <Icon name="lucide:trash-2" />
      </button>
    </div>
    <p v-if="blockIndex === i" class="error my-0 mr-10 ml-7 text-xs">{{ blockError }}</p>
    </div>
    <button class="small my-0 mr-10 ml-7 self-stretch" @click="add">+ Добавить ссылку</button>
  </div>
</template>
