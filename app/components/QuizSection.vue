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

const editorOpen = ref(false)
const editing = ref<QuizSummary | null>(null)
const deleting = ref<QuizSummary | null>(null)
const resultsFor = ref<QuizSummary | null>(null)
const taking = ref<QuizSummary | null>(null)
const deleteError = ref('')

function openCreate() {
  editing.value = null
  editorOpen.value = true
}
function openEdit(q: QuizSummary) {
  editing.value = q
  editorOpen.value = true
}
async function onSaved() {
  editorOpen.value = false
  editing.value = null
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
        @click="taking = q"
        @keydown.enter="taking = q"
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
          <IconBtn icon="lucide:users" label="Результаты" @click="resultsFor = q" />
          <template v-if="editable">
            <IconBtn icon="lucide:pencil" label="Редактировать" @click="openEdit(q)" />
            <IconBtn icon="lucide:trash-2" label="Удалить" danger @click="deleting = q" />
          </template>
        </div>
        <button v-else class="text-md whitespace-nowrap" @click.stop="taking = q">
          {{ q.myAttempts ? 'Пройти ещё раз' : 'Пройти' }}
        </button>
      </li>
    </ul>
    <p v-else class="muted">Проверок пока нет — материал можно пройти без самопроверки.</p>

    <QuizEditorModal
      v-if="editorOpen"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="editing?.id ?? null"
      @saved="onSaved"
      @close="editorOpen = false; editing = null"
    />
    <QuizRunnerModal
      v-if="taking"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="taking.id"
      @submitted="refresh()"
      @close="taking = null"
    />
    <QuizResultsModal
      v-if="resultsFor"
      :slug="slug"
      :material-id="materialId"
      :quiz-id="resultsFor.id"
      :title="resultsFor.title"
      @close="resultsFor = null"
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
