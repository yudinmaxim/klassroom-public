<script setup lang="ts">
import type { GradingScale } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { placeholderCover } from '~/utils/placeholder-cover'

/**
 * Настройки курса — отдельный роут /courses/<slug>/edit.
 * Данные общие с layout-страницей через useCourseContext.
 */
const route = useRoute()
const slug = computed(() => String(route.params.course))
const viewUrl = computed(() => `/courses/${slug.value}`)

const { data: coursePageData, refresh } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
if (!coursePageData.value?.canManage) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [
        { label: 'Курсы', to: '/' },
        { label: c.title, to: viewUrl.value },
        { label: 'Настройки' },
      ]
    : [{ label: 'Курсы', to: '/' }]
})

const form = reactive({
  title: '',
  description: '',
  scaleType: 'grade5' as GradingScale['type'],
})

// --- обложка: грузится/удаляется сразу (как вложения материалов) ---
const coverName = ref('')
const coverV = ref(0)
const coverBusy = ref(false)
const coverError = ref('')
const coverUrl = computed(() =>
  coverName.value ? `/api/courses/${slug.value}/cover?v=${coverV.value}` : '',
)
const coverDisplayUrl = computed(() =>
  coverUrl.value || (course.value ? placeholderCover(course.value.title) : ''),
)
watchEffect(() => {
  coverName.value = course.value?.cover ?? ''
})

async function uploadCover(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !slug.value) return
  coverBusy.value = true
  coverError.value = ''
  try {
    const fd = new FormData()
    fd.append('file', file)
    const r = await $fetch<{ cover: string }>(`/api/courses/${slug.value}/cover`, {
      method: 'POST',
      body: fd,
    })
    coverName.value = r.cover
    coverV.value = Date.now()
    await refresh()
  } catch (err) {
    coverError.value = errText(err, 'Не удалось загрузить обложку')
  } finally {
    coverBusy.value = false
  }
}

async function removeCover() {
  if (!slug.value) return
  coverBusy.value = true
  coverError.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/cover`, { method: 'DELETE' })
    coverName.value = ''
    coverV.value = Date.now()
    await refresh()
  } catch (err) {
    coverError.value = errText(err, 'Не удалось удалить обложку')
  } finally {
    coverBusy.value = false
  }
}

// --- защита от ухода без сохранения ---
const savedSnapshot = ref('')
let formReady = false
watch(course, (c) => {
  if (!c || formReady) return
  formReady = true
  form.title = c.title
  form.description = c.description
  form.scaleType = c.gradingScale.type
  savedSnapshot.value = settingsSnapshot()
}, { immediate: true })
function settingsSnapshot() {
  return JSON.stringify({ t: form.title, d: form.description, s: form.scaleType })
}
const dirty = computed(() => !!course.value && settingsSnapshot() !== savedSnapshot.value)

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

async function saveSettings() {
  if (!course.value) return
  saveError.value = ''
  saving.value = true
  try {
    const gradingScale: GradingScale =
      form.scaleType === 'points' ? { type: 'points', max: 100 } : { type: form.scaleType }
    await $fetch(`/api/courses/${course.value.slug}`, {
      method: 'PATCH',
      body: { title: form.title, description: form.description, gradingScale },
    })
    await refresh()
    savedSnapshot.value = ''
    await navigateTo(viewUrl.value)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось сохранить настройки')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Настройки курса</h1>
    </header>

    <div class="card">
      <form id="course-settings" class="form" @submit.prevent="saveSettings">
        <div class="grid gap-2 mb-3-5">
          <span class="text-sm font-semibold">Обложка курса</span>
          <div v-if="coverDisplayUrl">
            <img class="block w-full max-h-[260px] object-cover border border-line rounded-card" :src="coverDisplayUrl" alt="Обложка курса">
          </div>
          <div class="flex items-center gap-2-5">
            <label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp"
                hidden
                :disabled="coverBusy"
                @change="uploadCover"
              >
              <span class="inline-block px-3-5 py-2 border border-line rounded-control bg-bg-soft text-sm cursor-pointer hover:border-accent hover:text-accent">{{ coverUrl ? 'Заменить' : 'Выбрать файл' }}</span>
            </label>
            <button v-if="coverUrl" type="button" :disabled="coverBusy" @click="removeCover">
              Удалить обложку
            </button>
          </div>
          <p class="muted m-0 text-xs">png, jpg, gif, webp, avif, bmp — до 5 МБ.</p>
          <p v-if="coverError" class="error">{{ coverError }}</p>
        </div>
        <label>
          Название
          <input v-model="form.title" required>
        </label>
        <label>
          Описание
          <textarea v-model="form.description" rows="3" />
        </label>
        <label>
          Шкала оценивания
          <select v-model="form.scaleType">
            <option value="grade5">Оценки 2–5</option>
            <option value="points">Баллы (до 100)</option>
            <option value="passfail">Зачёт / незачёт</option>
          </select>
        </label>
        <p v-if="saveError" class="error">{{ saveError }}</p>
      </form>
    </div>
  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button class="primary" form="course-settings" :disabled="saving || !form.title">
      {{ saving ? 'Сохранение…' : 'Сохранить' }}
    </button>
    <button @click="cancelEdit">Отмена</button>
  </footer>

  <ConfirmModal
    v-if="leaveConfirmOpen"
    title="Несохранённые изменения"
    message="Настройки курса не сохранены. Уйти без сохранения?"
    confirm-label="Уйти без сохранения"
    danger
    @confirm="answerLeave(true)"
    @cancel="answerLeave(false)"
  />
  </div>
</template>
