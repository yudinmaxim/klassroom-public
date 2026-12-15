<script setup lang="ts">
import type { QuizAttempt } from '#shared/types'
import { errText } from '#shared/errors'

/** Результаты проверки для учителя: попытки всех учеников. */
const props = defineProps<{ slug: string, materialId: string, quizId: string, title: string }>()
const emit = defineEmits<{ close: [] }>()

const { data, error } = await useFetch<{ attempts: { username: string, attempts: QuizAttempt[] }[] }>(
  () => `/api/courses/${props.slug}/topics/${props.materialId}/quizzes/${props.quizId}/attempts`,
)
const loadError = ref('')
watchEffect(() => {
  if (error.value) loadError.value = errText(error.value, 'Не удалось загрузить результаты')
})

interface Row {
  username: string
  count: number
  best: number
  lastAt: string
  lastScore: number
  total: number
  expanded: boolean
}
const rows = computed<Row[]>(() =>
  (data.value?.attempts ?? []).map(a => {
    const last = a.attempts[a.attempts.length - 1]!
    return {
      username: a.username,
      count: a.attempts.length,
      best: Math.max(...a.attempts.map(x => x.score)),
      lastAt: last.submittedAt,
      lastScore: last.score,
      total: last.total,
      expanded: false,
    }
  }),
)
const byUser = computed(() => new Map((data.value?.attempts ?? []).map(a => [a.username, a.attempts])))

const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <BaseModal :title="`Результаты: ${title}`" size="lg" fullscreen swipe-close @close="emit('close')">
    <div class="overflow-y-auto p-1">
      <p v-if="loadError" class="error">{{ loadError }}</p>
      <p v-else-if="!rows.length" class="muted">Пока никто не проходил проверку.</p>
      <table v-else class="w-full border-collapse text-md">
        <thead>
          <tr>
            <th class="normal-case">Ученик</th>
            <th class="normal-case">Попыток</th>
            <th class="normal-case">Лучший</th>
            <th class="normal-case">Последний</th>
            <th class="normal-case">Дата</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="r in rows" :key="r.username">
            <tr class="cursor-pointer" @click="r.expanded = !r.expanded">
              <td>{{ r.username }}</td>
              <td>{{ r.count }}</td>
              <td>{{ r.best }}/{{ r.total }}</td>
              <td>{{ r.lastScore }}/{{ r.total }}</td>
              <td class="muted">{{ fmtDate(r.lastAt) }}</td>
            </tr>
            <tr v-if="r.expanded">
              <td colspan="5" class="bg-bg-soft">
                <div v-for="(a, i) in byUser.get(r.username)" :key="i" class="flex items-center gap-3-5 py-1 flex-wrap">
                  <span>Попытка {{ i + 1 }}: <b>{{ a.score }}/{{ a.total }}</b></span>
                  <span class="muted">{{ fmtDate(a.submittedAt) }}</span>
                  <div v-if="a.results" class="flex gap-1-5 flex-wrap">
                    <span
                      v-for="(res, qid) in a.results"
                      :key="qid"
                      class="text-xs px-2 py-px rounded-control"
                      :class="res.correct ? 'bg-ok/15 text-ok' : 'bg-danger/12 text-danger'"
                      :title="qid"
                    >{{ res.correct ? '✓' : '✗' }} {{ res.score }}</span>
                  </div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </BaseModal>
</template>
