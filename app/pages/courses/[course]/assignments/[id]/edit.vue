<script setup lang="ts">
import type { Assignment, ExternalLink } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { useEditorFileDrop, type MdEditorExpose } from '~/composables/useEditorFileDrop'
import { normalizeExternalUrl, isHttpUrl, urlDomain } from '#shared/url'
import { extractExternalLinks } from '~/utils/file-ref'

/**
 * Редактирование задания — отдельный роут /assignments/<id>/edit.
 * useFetch на тот же URL, что и у страницы просмотра: asyncData общие,
 * после PATCH refresh() обновляет и просмотр тоже.
 */
const route = useRoute()
const slug = computed(() => String(route.params.course))
const aid = computed(() => String(route.params.id))
const viewUrl = computed(() => `/courses/${slug.value}/assignments/${aid.value}`)

const { data, refresh, error: loadError } = await useFetch(
  `/api/courses/${slug.value}/assignments/${aid.value}`,
)
if (loadError.value) {
  throw createError({ statusCode: 404, message: 'Задание не найдено', fatal: true })
}

const { data: coursePageData } = useCourseContext()
if (!coursePageData.value?.canAssignments) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const assignment = computed<Assignment | null>(() => data.value?.assignment ?? null)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = assignment.value
    ? [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
        { label: 'Задания', to: `/courses/${slug.value}/assignments` },
        { label: assignment.value.title, to: viewUrl.value },
        { label: 'Редактирование' },
      ]
    : [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
      ]
})

const form = reactive({
  title: '',
  due: '',
  maxPoints: null as number | null,
  description: '',
  allowResubmit: true,
  links: [] as ExternalLink[],
  groups: [] as string[],
})

// --- защита от ухода без сохранения ---
const savedSnapshot = ref('')
// Форму заполняем один раз при загрузке: refresh() после save не должен
// затирать правки до навигации.
let formReady = false
watch(assignment, (a) => {
  if (!a || formReady) return
  formReady = true
  form.title = a.title
  form.due = a.due ?? ''
  form.maxPoints = a.maxPoints
  form.description = a.description
  form.allowResubmit = a.allowResubmit
  form.links = (a.links ?? []).map(l => ({ ...l }))
  form.groups = [...(a.groups ?? [])]
  savedSnapshot.value = editSnapshot()
}, { immediate: true })
function editSnapshot() {
  return JSON.stringify({
    t: form.title, d: form.due, m: form.maxPoints, c: form.description,
    r: form.allowResubmit, l: form.links, g: form.groups,
  })
}
const dirty = computed(() => !!assignment.value && editSnapshot() !== savedSnapshot.value)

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

// drag-and-drop чипов ссылок в редактор описания → markdown-ссылка
const descEditor = ref<MdEditorExpose | null>(null)
const descDrop = useEditorFileDrop(descEditor, () => [])

/** Выделить место в редакторе (для подсветки ссылки при блокировке удаления). */
function highlightDescRef(index: number, length: number) {
  const view = descEditor.value?.getEditorView?.()
  if (!view) return
  view.dispatch({ selection: { anchor: index, head: index + length }, scrollIntoView: true })
  view.focus()
}

/** Ссылки из текста → в блок «Ссылки» (дедуп по url). */
function syncLinksFromContent() {
  for (const l of extractExternalLinks(form.description)) {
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

const saveError = ref('')
const saving = ref(false)

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncLinksFromContent()
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}`, {
      method: 'PATCH',
      body: {
        title: form.title,
        due: form.due || null,
        maxPoints: form.maxPoints,
        description: form.description,
        allowResubmit: form.allowResubmit,
        links: validFormLinks(),
        groups: form.groups,
      },
    })
    await refresh()
    savedSnapshot.value = ''
    await navigateTo(viewUrl.value)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось сохранить задание')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div v-if="assignment" class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Редактирование задания</h1>
    </header>

    <p class="muted">
      Изменения применятся к уже выданному заданию — описание, ссылки и группы обновятся у всех, кому оно выдано.
    </p>

    <p v-if="saveError" class="error mb-2-5">{{ saveError }}</p>

    <div class="form">
      <label>
        Название
        <input v-model="form.title">
      </label>
      <div class="row gap-4">
        <label>
          Дата сдачи
          <input v-model="form.due" type="date">
        </label>
        <label>
          Макс. баллов
          <input v-model.number="form.maxPoints" type="number" min="1" max="1000" class="w-[110px]">
        </label>
        <label class="check">
          <input v-model="form.allowResubmit" type="checkbox">
          Разрешить пересдачу
        </label>
      </div>
      <div
        class="md-editor-wrap mt-2-5"
        @dragover="descDrop.onDragover"
        @dragleave="descDrop.onDragleave"
        @drop="descDrop.onDrop"
      >
        <MdEditor
          id="klassroom-assignment-edit-editor"
          ref="descEditor"
          v-model="form.description"
          language="en-US"
          :toolbars="MD_TOOLBARS"
        />
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Ссылки</h3>
        <LinksField v-model="form.links" :content="form.description" :highlight="highlightDescRef" />
      </div>
      <div class="mt-3-5">
        <GroupField v-model="form.groups" :slug="slug" />
      </div>
    </div>

  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button
      class="primary"
      :disabled="saving || form.title.trim().length < 3"
      @click="save"
    >
      {{ saving ? 'Сохраняю…' : 'Сохранить' }}
    </button>
    <button @click="cancelEdit">Отмена</button>
  </footer>

  <ConfirmModal
    v-if="leaveConfirmOpen"
    title="Несохранённые изменения"
    message="Задание не сохранено. Уйти без сохранения?"
    confirm-label="Уйти без сохранения"
    danger
    @confirm="answerLeave(true)"
    @cancel="answerLeave(false)"
  />
  </div>
</template>
