<script setup lang="ts">
import type { Assignment, ExternalLink } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { syncExternalLinks, validExternalLinks } from '~/utils/links'
import { attachmentRefMatches } from '~/utils/file-ref'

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
const { leaveConfirmOpen, answerLeave, leaveMessage } = useUnsavedGuard(dirty, 'Задание не сохранено')

// «Отмена» — обычный переход на просмотр: dirty перехватит leaveGuard
function cancelEdit() {
  void navigateTo(viewUrl.value)
}

// drag-and-drop чипов ссылок в редактор описания → markdown-ссылка
const descEditor = ref<{ highlight: (i: number, l: number) => void } | null>(null)

/** Выделить место в редакторе (для подсветки ссылки при блокировке удаления). */
function highlightDescRef(index: number, length: number) {
  descEditor.value?.highlight(index, length)
}

// --- вложения задания ---
const attachments = computed(() => assignment.value?.attachments ?? [])
function attachmentUrl(name: string) {
  return `/api/courses/${slug.value}/assignments/${aid.value}/attachments/${encodeURIComponent(name)}`
}
const uploadBusy = ref(false)
const uploadError = ref('')
async function uploadAttachment(file: File): Promise<boolean> {
  uploadError.value = ''
  uploadBusy.value = true
  try {
    const fd = new FormData()
    fd.append('file', file)
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}/attachments`, {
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
/** Файлы из ОС / буфера обмена: грузим, вернём имена для вставки в текст. */
async function uploadOsFiles(files: File[]): Promise<string[]> {
  const names: string[] = []
  for (const f of files) {
    if (await uploadAttachment(f)) names.push(f.name)
  }
  return names
}
async function removeAttachment(name: string) {
  uploadError.value = ''
  const refs = attachmentRefMatches(form.description, name)
  if (refs.length) {
    uploadError.value = `Файл «${name}» используется в тексте (${refs.length} раз). Сначала уберите ссылки на него.`
    highlightDescRef(refs[0]!.index, refs[0]!.length)
    return
  }
  try {
    await $fetch(attachmentUrl(name), { method: 'DELETE' })
    await refresh()
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось удалить файл')
  }
}

const saveError = ref('')
const saving = ref(false)

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncExternalLinks(form.links, form.description)
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}`, {
      method: 'PATCH',
      body: {
        title: form.title,
        due: form.due || null,
        maxPoints: form.maxPoints,
        description: form.description,
        allowResubmit: form.allowResubmit,
        links: validExternalLinks(form.links),
        groups: form.groups,
      },
    })
    await refresh()
    // помечаем сохранённое состояние, иначе guard спросит «уйти без сохранения?»
    savedSnapshot.value = editSnapshot()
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
      <div class="row gap-4 flex-wrap">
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
      <MdEditorField
        id="klassroom-assignment-edit-editor"
        ref="descEditor"
        v-model="form.description"
        :attachments="attachments"
        :on-os-files="uploadOsFiles"
        :attachment-url="attachmentUrl"
      />
      <div class="mt-3-5">
        <h3 class="mb-1-5">Вложения</h3>
        <AttachmentField
          :items="attachments"
          :busy="uploadBusy"
          :link-for="attachmentUrl"
          @upload="uploadAttachment"
          @remove="removeAttachment"
        />
        <p v-if="uploadError" class="error">{{ uploadError }}</p>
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
    :message="leaveMessage"
    confirm-label="Уйти без сохранения"
    danger
    @confirm="answerLeave(true)"
    @cancel="answerLeave(false)"
  />
  </div>
</template>
