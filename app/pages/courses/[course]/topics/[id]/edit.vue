<script setup lang="ts">
import type { DocPayload, ExternalLink } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { PUBLIC_GROUP } from '#shared/types'
import { MdEditor, MdPreview } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import type { MdEditorExpose } from '~/composables/useEditorFileDrop'
import { normalizeExternalUrl, isHttpUrl, urlDomain } from '#shared/url'
import { extractExternalLinks, attachmentRefMatches } from '~/utils/file-ref'
import { useMediaQuery } from '~/composables/useMediaQuery'

/**
 * Редактирование темы — отдельный роут /topics/<id>/edit.
 * useFetch на тот же URL, что и у страницы просмотра: asyncData общие,
 * после PATCH refresh() обновляет и просмотр тоже.
 */
const route = useRoute()
const slug = computed(() => String(route.params.course))
const materialId = computed(() => String(route.params.id))
const viewUrl = computed(() => `/courses/${slug.value}/topics/${materialId.value}`)

const { data, refresh, error: loadError } = await useFetch(
  `/api/courses/${slug.value}/topics/${materialId.value}`,
)
if (loadError.value) {
  throw createError({ statusCode: 404, message: 'Тема не найдена', fatal: true })
}

const { data: coursePageData } = useCourseContext()
if (!coursePageData.value?.canMaterials) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const material = computed(() => data.value?.material ?? null)
const docPayload = computed<DocPayload | null>(() =>
  material.value?.type === 'doc' ? (material.value.payload as DocPayload) : null,
)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = material.value
    ? [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
        { label: 'Темы', to: `/courses/${slug.value}/topics` },
        { label: material.value.title, to: viewUrl.value },
        { label: 'Редактирование' },
      ]
    : [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
      ]
})

const form = reactive({ title: '', content: '', links: [] as ExternalLink[], groups: [PUBLIC_GROUP] as string[] })

// --- защита от ухода без сохранения ---
const savedSnapshot = ref('')
// Форму заполняем один раз при загрузке материала: refresh() после
// загрузки вложения обновляет material, но не должен затирать правки.
let formReady = false
watch(material, (m) => {
  if (!m || formReady) return
  formReady = true
  form.title = m.title
  form.content = docPayload.value?.content ?? ''
  form.links = (docPayload.value?.links ?? []).map(l => ({ ...l }))
  form.groups = [...(m.groups ?? [PUBLIC_GROUP])]
  savedSnapshot.value = editSnapshot()
}, { immediate: true })
function editSnapshot() {
  return JSON.stringify({ t: form.title, c: form.content, l: form.links, g: form.groups })
}
const dirty = computed(() => !!material.value && editSnapshot() !== savedSnapshot.value)

// drag-and-drop чипов вложений/ссылок и файлов ОС в редактор → markdown
const topicEditor = ref<MdEditorExpose | null>(null)
const topicDrop = useEditorFileDrop(topicEditor, () => docPayload.value?.attachments ?? [], {
  onOsFiles: uploadOsFiles,
})

// Мобильный редактор: без live-сплита — явный режим «Текст»/«Просмотр»
// (MdPreview вместо MdEditor). На десктопе — split-превью (preview=true).
const isMobile = useMediaQuery('(max-width: 640px)')
const editorMode = ref<'edit' | 'preview'>('edit')
const editorToolbars = computed(() =>
  isMobile.value ? MD_TOOLBARS.filter(t => t !== 'preview') : MD_TOOLBARS,
)

const leaveConfirmOpen = ref(false)
let leaveResolve: ((v: boolean) => void) | null = null
const leaveGuard = () => {
  if (!dirty.value) return true
  return new Promise<boolean>((resolve) => {
    leaveResolve = resolve
    leaveConfirmOpen.value = true
  })
}
onBeforeRouteLeave(leaveGuard)
function answerLeave(stay: boolean) {
  leaveConfirmOpen.value = false
  leaveResolve?.(stay)
  leaveResolve = null
}
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!dirty.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

// «Отмена» — обычный переход на просмотр: dirty перехватит leaveGuard
function cancelEdit() {
  void navigateTo(viewUrl.value)
}

const saveError = ref('')
const saving = ref(false)

/** Ссылка из текста → в блок «Ссылки» (дедуп по url, title = текст или домен). */
function syncLinksFromContent() {
  for (const l of extractExternalLinks(form.content)) {
    const url = normalizeExternalUrl(l.url)
    if (!isHttpUrl(url)) continue
    if (form.links.some(x => normalizeExternalUrl(x.url.trim()) === url)) continue
    if (form.links.length >= 50) break
    form.links.push({ title: (l.title || urlDomain(url)).slice(0, 120), url })
  }
}

const validFormLinks = () =>
  form.links
    .map(l => ({ title: l.title.trim(), url: normalizeExternalUrl(l.url.trim()) }))
    .filter(l => l.title && isHttpUrl(l.url))

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncLinksFromContent()
    await $fetch(`/api/courses/${slug.value}/topics/${materialId.value}`, {
      method: 'PATCH',
      body: { title: form.title, content: form.content, links: validFormLinks(), groups: form.groups },
    })
    await refresh()
    savedSnapshot.value = ''
    await navigateTo(viewUrl.value)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось сохранить тему')
  } finally {
    saving.value = false
  }
}

// --- вложения ---
const uploadError = ref('')
const uploadBusy = ref(false)

async function uploadAttachment(file: File): Promise<boolean> {
  uploadError.value = ''
  uploadBusy.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    await $fetch(`/api/courses/${slug.value}/topics/${materialId.value}/attachments`, {
      method: 'POST',
      body: fd,
    })
    await refresh()
    return true
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось загрузить файл')
    return false
  } finally {
    uploadBusy.value = false
  }
}

/** Файлы, брошенные на редактор из ОС: грузим во вложения, вернём имена для вставки в текст. */
async function uploadOsFiles(files: File[]): Promise<string[]> {
  const names: string[] = []
  for (const f of files) {
    if (await uploadAttachment(f)) names.push(f.name)
  }
  return names
}

/** Выделить место в редакторе (для подсветки ссылки на файл). */
function highlightInEditor(index: number, length: number) {
  const view = topicEditor.value?.getEditorView?.()
  if (!view) return
  view.dispatch({ selection: { anchor: index, head: index + length }, scrollIntoView: true })
  view.focus()
}

async function removeAttachment(name: string) {
  uploadError.value = ''
  // файл упоминается в тексте — не даём удалить «молча», показываем место
  const refs = attachmentRefMatches(form.content, name)
  if (refs.length) {
    uploadError.value = `Файл «${name}» используется в тексте (${refs.length} раз). Сначала уберите ссылки на него.`
    highlightInEditor(refs[0].index, refs[0].length)
    return
  }
  try {
    await $fetch(
      `/api/courses/${slug.value}/topics/${materialId.value}/attachments/${encodeURIComponent(name)}`,
      { method: 'DELETE' },
    )
    await refresh()
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось удалить файл')
  }
}

const attachmentUrl = (name: string) =>
  `/api/courses/${slug.value}/topics/${materialId.value}/attachments/${encodeURIComponent(name)}`
</script>

<template>
  <div v-if="material" class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Редактирование темы</h1>
    </header>

    <p v-if="saveError" class="error mb-2-5">{{ saveError }}</p>

    <div>
      <label>
        Название
        <input v-model="form.title">
      </label>
      <div v-if="isMobile" class="editor-mode-tabs" role="tablist">
        <button
          type="button"
          :class="{ active: editorMode === 'edit' }"
          @click="editorMode = 'edit'"
        >Текст</button>
        <button
          type="button"
          :class="{ active: editorMode === 'preview' }"
          @click="editorMode = 'preview'"
        >Просмотр</button>
      </div>
      <div
        class="md-editor-wrap mt-2-5"
        @dragover="topicDrop.onDragover"
        @dragleave="topicDrop.onDragleave"
        @drop="topicDrop.onDrop"
      >
        <MdEditor
          v-if="!isMobile || editorMode === 'edit'"
          :key="isMobile ? 'mobile' : 'desktop'"
          id="klassroom-topic-edit-editor"
          ref="topicEditor"
          v-model="form.content"
          language="en-US"
          :toolbars="editorToolbars"
          :preview="!isMobile"
        />
        <MdPreview v-else :model-value="form.content" />
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Вложения</h3>
        <details class="hint">
          <summary>Как прикреплять файлы</summary>
          <p class="muted mb-1-5 mt-1-5 text-xs leading-[1.5]">
            Файл можно перетащить прямо в текст — вставится markdown-ссылка.
            В тексте: <code>![подпись](имя-файла.png)</code> — встроенная картинка,
            <code>[имя-файла.pdf](имя-файла.pdf)</code> — ссылка на файл (клик открывает предпросмотр).
            Удалить файл, который упоминается в тексте, нельзя — сначала уберите ссылки на него.
          </p>
        </details>
        <AttachmentField
          :items="docPayload?.attachments ?? []"
          :busy="uploadBusy"
          :link-for="attachmentUrl"
          draggable
          @upload="uploadAttachment"
          @remove="removeAttachment"
        />
        <p v-if="uploadError" class="error">{{ uploadError }}</p>
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Ссылки</h3>
        <LinksField v-model="form.links" :content="form.content" :highlight="highlightInEditor" />
      </div>
      <div class="mt-3-5">
        <GroupField v-model="form.groups" :slug="slug" />
      </div>
      <QuizSection :slug="slug" :material-id="material.id" />
    </div>

  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button class="primary" :disabled="saving || !form.title" @click="save">
      {{ saving ? 'Сохраняю…' : 'Сохранить' }}
    </button>
    <button @click="cancelEdit">Отмена</button>
  </footer>

  <ConfirmModal
    v-if="leaveConfirmOpen"
    title="Несохранённые изменения"
    message="Тема не сохранена. Уйти без сохранения?"
    confirm-label="Уйти без сохранения"
    danger
    @confirm="answerLeave(true)"
    @cancel="answerLeave(false)"
  />
  </div>
</template>
