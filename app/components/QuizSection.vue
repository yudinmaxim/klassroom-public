<script setup lang="ts">
import type { QuizSummary } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

/** Блок «Закрепление материала» на странице темы: список проверок + действия. */
const props = withDefaults(defineProps<{ slug: string, materialId: string, editable?: boolean }>(), { editable: true })

const { data: coursePageData } = useCourseContext()
const canEdit = computed(() => coursePageData.value?.canMaterials ?? false)

const { data, refresh } = await useFetch<{ quizzes: QuizSummary[] }>(
  () => `/api/courses/${props.slug}/topics/${props.materialId}/quizzes`,
)
const quizzes = computed(() => data.value?.quizzes ?? [])

// Модалки проверок живут в query-параметрах роута (?quizRun/?quizResults/?quizEdit)
// — «Назад» браузера закрывает их, deep-link открывает.
const runModal = useRouteModal('quizRun')
const resultsModal = useRouteModal('quizResults')
const editModal = useRouteModal('quizEdit')

const deleting = ref<QuizSummary | null>(null)
const deleteError = ref('')

const resultsQuiz = computed(() =>
  quizzes.value.find(q => q.id === resultsModal.routeValue.value) ?? null,
)
const editQuizId = computed(() => {
  const v = editModal.routeValue.value
  return v && v !== 'new' ? v : null
})

function openCreate() {
  void editModal.open('new')
}
function openEdit(q: QuizSummary) {
  void editModal.open(q.id)
}
async function onSaved() {
  await editModal.close()
  await refresh()
}
async function confirmDelete() {
  const q = deleting.value
  if (!q) return
  deleteError.value = ''
  try {
    await $fetch(`/api/courses/${props.slug}/topics/${props.materialId}/quizzes/${q.id}`, { method: 'DELETE' })
    deleting.value = null
    await refresh()
  } catch (e) {
    deleteError.value = errText(e, 'Не удалось удалить проверку')
  }
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <section v-if="quizzes.length || canEdit" class="mt-7 border-t border-t-line pt-5">
    <div class="flex items-center justify-between gap-3 max-md:flex-col max-md:items-start">
      <h2 class="m-0 text-2xl">Закрепление материала</h2>
      <button v-if="canEdit && editable" class="primary max-md:w-full" @click="openCreate">Создать проверку</button>
    </div>

    <p v-if="deleteError" class="error">{{ deleteError }}</p>

    <ul v-if="quizzes.length" class="list-none mt-3 mx-0 mb-0 p-0 flex flex-col gap-2">
      <li
        v-for="q in quizzes"
        :key="q.id"
        class="flex items-center gap-3 px-3-5 py-2-5 border border-line rounded-field bg-card max-w-[480px] cursor-pointer hover:border-accent"
        tabindex="0"
        @click="runModal.open(q.id)"
        @keydown.enter="runModal.open(q.id)"
      >
        <div class="flex-1 min-w-0">
          <span class="font-semibold">{{ q.title }}</span>
          <p class="muted mt-0-5 mb-0 text-xs">
            {{ q.questionCount }} вопр. · {{ q.totalPoints }} б. · обновлена {{ fmtDate(q.updatedAt) }}
            <template v-if="!canEdit && q.myAttempts">
              · попыток: {{ q.myAttempts }}<template v-if="q.myBestScore != null"> · лучший результат: {{ q.myBestScore }}/{{ q.totalPoints }}</template>
            </template>
          </p>
        </div>
        <div v-if="canEdit" class="flex gap-1" @click.stop>
          <IconBtn icon="lucide:users" label="Результаты" @click="resultsModal.open(q.id)" />
          <template v-if="editable">
            <IconBtn icon="lucide:pencil" label="Редактировать" @click="openEdit(q)" />
            <IconBtn icon="lucide:trash-2" label="Удалить" danger @click="deleting = q" />
          </template>
        </div>
        <button v-else class="text-md whitespace-nowrap" @click.stop="runModal.open(q.id)">
          {{ q.myAttempts ? 'Пройти ещё раз' : 'Пройти' }}
        </button>
      </li>
    </ul>
    <p v-else class="muted">Проверок пока нет — материал можно пройти без самопроверки.</p>

    <QuizEditorModal
      v-if="editModal.routeValue.value"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="editQuizId"
      @saved="onSaved"
      @close="editModal.close"
    />
    <QuizRunnerModal
      v-if="runModal.routeValue.value"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="runModal.routeValue.value"
      @submitted="refresh()"
      @close="runModal.close"
    />
    <QuizResultsModal
      v-if="resultsQuiz"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="resultsQuiz.id"
      :title="resultsQuiz.title"
      @close="resultsModal.close"
    />
    <ConfirmModal
      v-if="deleting"
      title="Удалить проверку?"
      :message="`«${deleting.title}» будет удалена вместе с ответами учеников.`"
      confirm-label="Удалить"
      danger
      @confirm="confirmDelete"
      @cancel="deleting = null"
    />
  </section>
</template>
