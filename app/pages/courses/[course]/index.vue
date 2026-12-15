<script setup lang="ts">
import type { GradingScale } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { placeholderCover } from '~/utils/placeholder-cover'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const canManage = computed(() => coursePageData.value?.canManage ?? false)
const slug = computed(() => course.value?.slug ?? '')
const editUrl = computed(() => `/courses/${slug.value}/edit`)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title }]
    : [{ label: 'Курсы', to: '/' }]
})

// --- обложка (только просмотр; загрузка/удаление — на /edit) ---
const coverName = ref('')
watchEffect(() => {
  coverName.value = course.value?.cover ?? ''
})
const coverUrl = computed(() =>
  coverName.value ? `/api/courses/${slug.value}/cover` : '',
)
// без загруженной обложки показываем сгенерированную заглушку (как на карточках)
const coverDisplayUrl = computed(() =>
  coverUrl.value || (course.value ? placeholderCover(course.value.title) : ''),
)

// --- удаление курса (?delete=1) ---
const deleteModal = useRouteModal('delete')
const showDelete = computed(() => deleteModal.routeValue.value !== null)
const deleteInput = ref('')
const deleting = ref(false)
const deleteError = ref('')
const deleteReady = computed(() =>
  course.value && deleteInput.value.trim() === course.value.title,
)

watch(showDelete, (v) => { if (v) { deleteInput.value = ''; deleteError.value = '' } })

async function confirmDelete() {
  const c = course.value
  if (!c || !deleteReady.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await $fetch(`/api/courses/${c.slug}`, { method: 'DELETE' })
    await navigateTo('/')
  } catch (e) {
    deleteError.value = errText(e, 'Не удалось удалить курс')
    deleting.value = false
  }
}

const scaleLabel: Record<GradingScale['type'], string> = {
  grade5: 'Оценки 2–5',
  points: 'Баллы (до 100)',
  passfail: 'Зачёт / незачёт',
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <!-- Просмотр -->
    <div class="min-w-0">
      <div class="flex items-center justify-between gap-2-5">
        <SectionHead>О курсе</SectionHead>
        <div v-if="canManage" class="page-actions inline-flex gap-1-5">
          <span class="tip">
            <button class="icon-btn" aria-label="Редактировать курс" @click="navigateTo(editUrl)">
              <Icon name="lucide:pencil" />
            </button>
            <span class="tip-body">Редактировать</span>
          </span>
          <span class="tip">
            <button
              class="icon-btn danger"
              aria-label="Удалить курс"
              @click="deleteModal.open('1')"
            >
              <Icon name="lucide:trash-2" />
            </button>
            <span class="tip-body">Удалить курс</span>
          </span>
        </div>
      </div>
      <!-- обложка баннером: те же пропорции, что у превью в форме -->
      <img v-if="coverDisplayUrl" class="block w-full max-h-[260px] object-cover rounded-card mt-3-5 mb-7" :src="coverDisplayUrl" alt="Обложка курса">
      <p v-if="course?.description" class="mt-1-5 mb-2-5 whitespace-pre-wrap">{{ course.description }}</p>
      <p v-else class="muted">Описание не задано.</p>
      <p class="muted m-0 text-sm">
        Шкала оценивания: {{ scaleLabel[course?.gradingScale.type ?? 'grade5'] }}
        · Учеников: {{ course?.students.length ?? 0 }}
      </p>
    </div>
  </div>

  <!-- удаление курса: подтверждение вводом названия -->
  <BaseModal v-if="showDelete" title="Удалить курс?" sheet @close="deleteModal.close()">
    <p>
      Курс <strong>«{{ course?.title }}»</strong> и все его материалы,
      задания и сдачи будут удалены безвозвратно.
    </p>
    <label class="mt-2-5">
      Для подтверждения введите название курса
      <input v-model="deleteInput" :placeholder="course?.title" autocomplete="off">
    </label>
    <p v-if="deleteError" class="error">{{ deleteError }}</p>
    <template #foot>
      <button @click="deleteModal.close()">Отмена</button>
      <button class="danger-btn" :disabled="!deleteReady || deleting" @click="confirmDelete">
        {{ deleting ? 'Удаление…' : 'Удалить курс' }}
      </button>
    </template>
  </BaseModal>
  </div>
</template>
