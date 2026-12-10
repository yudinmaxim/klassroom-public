<script setup lang="ts">
import { MdPreview } from 'md-editor-v3'
import { highlightText } from '@speed-highlight/core'
import 'md-editor-v3/lib/style.css'
import '@speed-highlight/core/themes/github-light.css'

/** Модалка предпросмотра файла: рендер по расширению (img/pdf/media/md/csv/text/other). */
const props = withDefaults(defineProps<{
  file: { name: string, url: string } | null
  /** Все файлы набора — для циклической навигации стрелками */
  files?: { name: string, url: string }[]
}>(), { files: () => [] })
const emit = defineEmits<{ close: [], nav: [dir: number] }>()

const fileIndex = computed(() =>
  props.files.findIndex(f => f.url === props.file?.url),
)
const hasNav = computed(() => props.files.length > 1 && fileIndex.value >= 0)
const prevFile = computed(() =>
  hasNav.value ? props.files[(fileIndex.value - 1 + props.files.length) % props.files.length] : null,
)
const nextFile = computed(() =>
  hasNav.value ? props.files[(fileIndex.value + 1) % props.files.length] : null,
)

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'])
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac'])
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v'])
const MD_EXT = new Set(['md', 'markdown'])
const TEXT_EXT = new Set([
  'txt', 'text', 'log', 'json', 'js', 'mjs', 'ts', 'vue', 'html', 'htm', 'css', 'scss',
  'sql', 'sh', 'bash', 'env', 'xml', 'yaml', 'yml', 'ini', 'cfg', 'toml', 'py',
])

const ext = computed(() => props.file?.name.split('.').pop()?.toLowerCase() ?? '')
const kind = computed<'image' | 'pdf' | 'audio' | 'video' | 'md' | 'csv' | 'text' | 'other'>(() => {
  if (IMAGE_EXT.has(ext.value)) return 'image'
  if (ext.value === 'pdf') return 'pdf'
  if (AUDIO_EXT.has(ext.value)) return 'audio'
  if (VIDEO_EXT.has(ext.value)) return 'video'
  if (MD_EXT.has(ext.value)) return 'md'
  if (ext.value === 'csv') return 'csv'
  if (TEXT_EXT.has(ext.value)) return 'text'
  return 'other'
})

// текстовые форматы тянем целиком для <pre>/таблицы/MdPreview/подсветки
const highlighted = ref('')
const text = ref('')
const textLoading = ref(false)
const textError = ref('')
const NEED_TEXT = new Set(['md', 'csv', 'text'])
watch(() => props.file, async (f) => {
  text.value = ''
  highlighted.value = ''
  textError.value = ''
  textLoading.value = false
  if (!f || !NEED_TEXT.has(kind.value)) return
  textLoading.value = true
  try {
    const res = await fetch(f.url)
    if (!res.ok) throw new Error(String(res.status))
    text.value = await res.text()
  } catch {
    textError.value = 'Не удалось загрузить файл'
  } finally {
    textLoading.value = false
  }
}, { immediate: true })

// подсветка кода для текстовых файлов (speed-highlight, язык по расширению)
const HL_LANG: Record<string, string> = {
  py: 'py', json: 'json', js: 'js', mjs: 'js', ts: 'ts', html: 'html', htm: 'html',
  vue: 'html', css: 'css', scss: 'css', sql: 'sql', sh: 'bash', bash: 'bash',
  yaml: 'yaml', yml: 'yaml', xml: 'xml', ini: 'ini', cfg: 'ini', toml: 'toml',
  log: 'log', env: 'ini', txt: 'plain', text: 'plain',
}
// json показываем с отступами (pretty-print), остальное — как есть
const displayText = computed(() => {
  if (ext.value === 'json' && text.value) {
    try { return JSON.stringify(JSON.parse(text.value), null, 2) } catch { /* сырой текст */ }
  }
  return text.value
})
watch([displayText, () => ext.value], async ([src]) => {
  highlighted.value = ''
  if (!src || kind.value !== 'text') return
  try {
    highlighted.value = await highlightText(src, (HL_LANG[ext.value] ?? 'plain') as never, true)
  } catch {
    highlighted.value = ''
  }
})

// csv → таблица (первая строка — заголовок)
const csvRows = computed(() => {
  if (kind.value !== 'csv' || !text.value) return []
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQ = false
  for (let i = 0; i < text.value.length; i++) {
    const c = text.value[i]!
    if (inQ) {
      if (c === '"') {
        if (text.value[i + 1] === '"') { cell += '"'; i++ } else inQ = false
      } else cell += c
    } else if (c === '"') inQ = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text.value[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell)
  if (row.length > 1 || row[0] !== '') rows.push(row)
  return rows
})

// Esc закрывает, ←/→ листают файлы по кругу
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
  else if (e.key === 'ArrowLeft' && props.files.length > 1) emit('nav', -1)
  else if (e.key === 'ArrowRight' && props.files.length > 1) emit('nav', 1)
}
let keyBound = false
watch(() => props.file, (f) => {
  if (f && !keyBound) {
    document.addEventListener('keydown', onKeydown)
    keyBound = true
  } else if (!f && keyBound) {
    document.removeEventListener('keydown', onKeydown)
    keyBound = false
  }
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
</script>

<template>
  <BaseModal
    v-if="file"
    :title="file.name"
    size="xl"
    fullscreen
    @close="emit('close')"
  >
    <template #head>
      <div class="modal-head">
        <h2 class="truncate max-w-[70%]">{{ file.name }}</h2>
        <div class="row gap-2">
          <template v-if="hasNav">
            <span class="tip">
              <button class="icon-btn" :aria-label="`Предыдущий файл: ${prevFile?.name}`" @click="emit('nav', -1)">
                <Icon name="lucide:chevron-left" />
              </button>
              <span class="tip-body wrap-anywhere">{{ prevFile?.name }}</span>
            </span>
            <span class="muted text-xs whitespace-nowrap">{{ fileIndex + 1 }}/{{ files.length }}</span>
            <span class="tip">
              <button class="icon-btn" :aria-label="`Следующий файл: ${nextFile?.name}`" @click="emit('nav', 1)">
                <Icon name="lucide:chevron-right" />
              </button>
              <span class="tip-body wrap-anywhere">{{ nextFile?.name }}</span>
            </span>
          </template>
          <span class="tip">
            <a
              class="icon-btn border border-line bg-card text-ink no-underline hover:border-accent hover:text-accent"
              :href="file.url"
              download
              aria-label="Скачать файл"
            >
              <Icon name="lucide:download" />
            </a>
            <span class="tip-body">Скачать</span>
          </span>
          <button class="icon-btn" aria-label="Закрыть" @click="emit('close')">
            <Icon name="lucide:x" />
          </button>
        </div>
      </div>
    </template>

      <div class="flex-1 min-h-0 overflow-auto flex flex-col">
        <img v-if="kind === 'image'" :src="file.url" :alt="file.name" class="max-w-full max-h-full object-contain m-auto">
        <iframe v-else-if="kind === 'pdf'" :src="file.url" class="flex-1 w-full min-h-[60vh] border border-line rounded-control bg-[#525659]" />
        <audio v-else-if="kind === 'audio'" :src="file.url" controls class="m-auto w-full max-w-[480px]" />
        <video v-else-if="kind === 'video'" :src="file.url" controls class="w-full max-h-full m-auto" />
        <template v-else-if="NEED_TEXT.has(kind)">
          <p v-if="textLoading" class="muted">Загрузка…</p>
          <p v-else-if="textError" class="error">{{ textError }}</p>
          <template v-else>
            <MdPreview v-if="kind === 'md'" :model-value="text" class="text-md" />
            <div v-else-if="kind === 'csv' && csvRows.length" class="overflow-auto border border-line rounded-control">
              <table class="border-collapse w-full text-sm">
                <thead>
                  <tr>
                    <th
                      v-for="(c, i) in csvRows[0]"
                      :key="i"
                      class="border border-line px-2-5 py-1-5 text-left whitespace-nowrap bg-bg-soft"
                    >{{ c }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(r, ri) in csvRows.slice(1)" :key="ri">
                    <td
                      v-for="(c, ci) in r"
                      :key="ci"
                      class="border border-line px-2-5 py-1-5 text-left whitespace-nowrap"
                    >{{ c }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <!-- eslint-disable-next-line vue/no-v-html -- подсветка экранирует исходник -->
            <div v-else-if="kind === 'text' && highlighted" class="shj-lang-code font-mono text-sm leading-[1.5] whitespace-pre bg-bg-soft border border-line rounded-control m-0 px-3 py-2 overflow-auto" v-html="highlighted" />
            <pre v-else class="m-0 p-3 font-mono text-sm leading-[1.55] whitespace-pre-wrap wrap-anywhere bg-bg-soft border border-line rounded-control">{{ displayText }}</pre>
          </template>
        </template>
        <div v-else class="m-auto text-center flex flex-col gap-3 items-center">
          <p class="muted">Предпросмотр для этого типа файла недоступен.</p>
          <a class="primary" :href="file.url" download>Скачать файл</a>
        </div>
      </div>
  </BaseModal>
</template>
