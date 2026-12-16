<script setup lang="ts">
import { errText } from '#shared/errors'
import type { ExternalLink } from '#shared/types'
import { useCourseContext } from '~/composables/useCourseContext'
import { syncExternalLinks, validExternalLinks } from '~/utils/links'
import { attachmentRefMatches } from '~/utils/file-ref'
import { PUBLIC_GROUP } from '#shared/types'

const route = useRoute()
const slug = computed(() => String(route.params.course))

const { data: coursePageData } = useCourseContext()
if (!coursePageData.value?.canAssignments) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = [
    { label: 'Курсы', to: '/' },
    { label: courseTitle, to: `/courses/${slug.value}` },
    { label: 'Новое задание' },
  ]
})

const form = reactive({
  title: '',
  due: '',
  maxPoints: null as number | null,
  description: '',
  allowResubmit: true,
  links: [] as ExternalLink[],
  groups: [PUBLIC_GROUP] as string[],
})

const saveError = ref('')
const saving = ref(false)
const canSave = computed(() => form.title.trim().length >= 3)

// drag-and-drop чипов ссылок в редактор описания → markdown-ссылка
const descEditor = ref<{ highlight: (i: number, l: number) => void } | null>(null)

/** Выделить место в редакторе (для подсветки ссылки при блокировке удаления). */
function highlightInEditor(index: number, length: number) {
  descEditor.value?.highlight(index, length)
}

/** Тело запроса на создание/обновление задания из формы. */
function formBody() {
  return {
    title: form.title,
    due: form.due || null,
    maxPoints: form.maxPoints,
    description: form.description,
    allowResubmit: form.allowResubmit,
    links: validExternalLinks(form.links),
    groups: form.groups,
  }
}

const createdId = ref('')

/** Ленивая материализация задания: создаём на диске при первом сохранении/вложении. */
async function ensureCreated(): Promise<string> {
  if (createdId.value) return createdId.value
  const res = await $fetch<{ assignment: { id: string } }>(
    `/api/courses/${slug.value}/assignments`,
    { method: 'POST', body: formBody() },
  )
  createdId.value = res.assignment.id
  // запомним черновик: если страницу перезагрузят без сохранения, её подчистят при следующем заходе
  sessionStorage.setItem(draftKey.value, createdId.value)
  return createdId.value
}

// --- защита от потери черновика, созданного при загрузке файла ---
const saved = ref(false)
const draftKey = computed(() => `klassroom:assignment-draft:${slug.value}`)
const draftDirty = computed(() => !!createdId.value && !saved.value)
const formTouched = computed(() =>
  !!form.title.trim() || !!form.description.trim() || !!form.due
  || form.maxPoints !== null || form.links.length > 0,
)
const dirty = computed(() => !saved.value && (draftDirty.value || formTouched.value))
const { leaveConfirmOpen, answerLeave, leaveMessage } = useUnsavedGuard(dirty, 'Задание не сохранено')

/** Удалить лениво созданный черновик и его файлы. */
async function dropDraft() {
  const id = createdId.value
  if (import.meta.client) sessionStorage.removeItem(draftKey.value)
  if (!id) return
  try {
    await $fetch(`/api/courses/${slug.value}/assignments/${id}`, { method: 'DELETE' })
  } catch { /* уже удалён */ }
}

function confirmLeave() {
  void dropDraft().finally(() => answerLeave(true))
}

onMounted(() => {
  // остаток от прошлого визита (перезагрузка/закрытие вкладки) подчищаем
  const leftover = sessionStorage.getItem(draftKey.value)
  if (!leftover) return
  sessionStorage.removeItem(draftKey.value)
  void $fetch(`/api/courses/${slug.value}/assignments/${leftover}`, { method: 'DELETE' }).catch(() => {})
})

// полная выгрузка страницы (перезагрузка/закрытие): keepalive-запрос доживёт
function onPageHide(e: PageTransitionEvent) {
  if (e.persisted || !draftDirty.value) return
  const id = createdId.value
  sessionStorage.removeItem(draftKey.value)
  void fetch(`/api/courses/${slug.value}/assignments/${id}`, {
    method: 'DELETE',
    keepalive: true,
  }).catch(() => {})
}
onMounted(() => window.addEventListener('pagehide', onPageHide))
onBeforeUnmount(() => window.removeEventListener('pagehide', onPageHide))

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncExternalLinks(form.links, form.description)
    const existed = !!createdId.value
    const target = await ensureCreated()
    if (existed) {
      // задание создано лениво при вложении файла — досохраняем правки
      await $fetch(`/api/courses/${slug.value}/assignments/${target}`, {
        method: 'PATCH',
        body: formBody(),
      })
    }
    saved.value = true
    sessionStorage.removeItem(draftKey.value)
    await navigateTo(`/courses/${slug.value}/assignments/${target}`)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось создать задание')
  } finally {
    saving.value = false
  }
}

// --- вложения (ленивое создание задания) ---
const attachments = ref<string[]>([])
const uploadError = ref('')
const uploadBusy = ref(false)
function attachmentUrl(name: string) {
  return `/api/courses/${slug.value}/assignments/${createdId.value}/attachments/${encodeURIComponent(name)}`
}

/** Файлы из ОС / буфера: грузим (задание создаётся лениво), вернём имена для вставки. */
async function uploadOsFiles(files: File[]): Promise<string[]> {
  uploadError.value = ''
  if (form.title.trim().length < 3) {
    uploadError.value = 'Укажите название задания, чтобы прикрепить файл'
    return []
  }
  uploadBusy.value = true
  const names: string[] = []
  try {
    const target = await ensureCreated()
    for (const f of files) {
      const fd = new FormData()
      fd.append('file', f)
      try {
        await $fetch(`/api/courses/${slug.value}/assignments/${target}/attachments`, {
          method: 'POST',
          body: fd,
        })
        names.push(f.name)
        if (!attachments.value.includes(f.name)) attachments.value.push(f.name)
      } catch (e) {
        uploadError.value = errText(e, 'Не удалось прикрепить файл')
      }
    }
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось создать задание')
  } finally {
    uploadBusy.value = false
  }
  return names
}

async function removeAttachment(name: string) {
  if (!createdId.value) return
  uploadError.value = ''
  const refs = attachmentRefMatches(form.description, name)
  if (refs.length) {
    uploadError.value = `Файл «${name}» используется в тексте (${refs.length} раз). Сначала уберите ссылки на него.`
    highlightInEditor(refs[0]!.index, refs[0]!.length)
    return
  }
  try {
    await $fetch(attachmentUrl(name), { method: 'DELETE' })
    attachments.value = attachments.value.filter(n => n !== name)
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось удалить файл')
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Новое задание</h1>
    </header>

    <p class="muted">Задание создаётся в статусе «Не выдано» — при выдаче выберете, кому его показать: всем или конкретным ученикам.</p>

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
        id="klassroom-assignment-new-editor"
        ref="descEditor"
        v-model="form.description"
        class="mt-2-5"
        :attachments="attachments"
        :on-os-files="uploadOsFiles"
        :attachment-url="attachmentUrl"
      />
      <div class="mt-3-5">
        <h3 class="mb-1-5">Вложения</h3>
        <p v-if="!createdId" class="muted text-xs mb-1-5">
          Укажите название — задание создастся автоматически при первом файле.
          Если уйти без сохранения, черновик и файлы удалятся.
        </p>
        <AttachmentField
          :items="attachments"
          :busy="uploadBusy"
          :link-for="attachmentUrl"
          @upload="uploadOsFiles([$event])"
          @remove="removeAttachment"
        />
        <p v-if="uploadError" class="error">{{ uploadError }}</p>
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Ссылки</h3>
        <LinksField v-model="form.links" :content="form.description" :highlight="highlightInEditor" />
      </div>
      <div class="mt-3-5">
        <GroupField v-model="form.groups" :slug="slug" />
      </div>
    </div>

  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button class="primary" :disabled="saving || !canSave" @click="save">
      {{ saving ? 'Сохраняю…' : createdId ? 'Сохранить' : 'Создать задание' }}
    </button>
    <button @click="navigateTo(`/courses/${slug}`)">Отмена</button>
  </footer>

  <ConfirmModal
    v-if="leaveConfirmOpen"
    title="Несохранённые изменения"
    :message="leaveMessage"
    confirm-label="Уйти без сохранения"
    danger
    @confirm="confirmLeave"
    @cancel="answerLeave(false)"
  />
  </div>
</template>
