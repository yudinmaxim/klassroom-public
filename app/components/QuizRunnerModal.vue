<script setup lang="ts">
import type { Quiz, QuizAttempt, QuizQuestion } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

/** Модалка прохождения проверки «Закрепление материала» + история попыток. */
const props = defineProps<{ slug: string, materialId: string, quizId: string }>()
const emit = defineEmits<{ close: [], submitted: [] }>()

const quizUrl = computed(() => `/api/courses/${props.slug}/topics/${props.materialId}/quizzes/${props.quizId}`)

const { data, pending: loading, error: loadError } = useLazyFetch<{ quiz: Quiz }>(quizUrl)
const quiz = computed(() => data.value?.quiz ?? null)

const { data: coursePageData } = useCourseContext()
const canEdit = computed(() => coursePageData.value?.canMaterials ?? false)

const { data: me } = useFetch<{ user?: { username?: string } }>('/api/auth/me', { key: 'me' })
const myUsername = computed(() => me.value?.user?.username ?? '')

// --- состояние ответов ---
// single/truefalse: optionId; multi: optionId[]; fill: string[]; order: itemId[] (порядок выбора)
const answers = reactive<Record<string, unknown>>({})

// order-вопросы: перемешанный список элементов (перемешиваем один раз)
const orderPools = reactive<Record<string, { id: string, text: string }[]>>({})
watchEffect(() => {
  for (const qu of quiz.value?.questions ?? []) {
    if (qu.type === 'order' && qu.items && !orderPools[qu.id]) {
      orderPools[qu.id] = shuffle([...qu.items])
    }
  }
})
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j]!, arr[i]!]
  }
  return arr
}

function orderAnswer(qu: QuizQuestion): string[] {
  const v = answers[qu.id]
  return Array.isArray(v) ? v as string[] : []
}
function moveOrderItem(qu: QuizQuestion, itemId: string, dir: -1 | 1) {
  const list = orderAnswer(qu)
  const i = list.indexOf(itemId)
  const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return
  const next = [...list]
  ;[next[i], next[j]] = [next[j]!, next[i]!]
  answers[qu.id] = next
}

// fill: promptHtml содержит {{n}} — разбиваем на сегменты и инпуты
function fillSegments(qu: QuizQuestion): { html: string, blank: number }[] {
  const html = qu.promptHtml ?? qu.prompt
  const parts = html.split(/(\{\{\s*\d+\s*\}\})/g)
  const out: { html: string, blank: number }[] = []
  for (const p of parts) {
    const m = p.match(/^\{\{\s*(\d+)\s*\}\}$/)
    if (m) out.push({ html: '', blank: Number(m[1]) })
    else if (p) out.push({ html: p, blank: 0 })
  }
  return out
}
function blankCountOf(qu: QuizQuestion): number {
  let max = 0
  for (const m of qu.prompt.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]))
  return max
}
function fillAnswer(qu: QuizQuestion, n: number): string {
  const v = answers[qu.id]
  return Array.isArray(v) ? String(v[n - 1] ?? '') : ''
}
function setFillAnswer(qu: QuizQuestion, n: number, v: string) {
  const arr = Array.from({ length: blankCountOf(qu) }, (_, i) => {
    const cur = answers[qu.id]
    return Array.isArray(cur) ? String(cur[i] ?? '') : ''
  })
  arr[n - 1] = v
  answers[qu.id] = arr
}

// --- форматирование ответов для разбора ---
function optionText(qu: QuizQuestion, id: string) {
  return qu.options?.find(o => o.id === id)?.text ?? qu.items?.find(o => o.id === id)?.text ?? id
}
function correctIds(qu: QuizQuestion): string[] {
  if (qu.type === 'multi') return Array.isArray(qu.correct) ? qu.correct : []
  return typeof qu.correct === 'string' ? [qu.correct] : []
}
function formatGiven(qu: QuizQuestion, given: unknown): string {
  if (given === undefined || given === null || given === '') return '—'
  if (qu.type === 'text') return String(given)
  if (qu.type === 'fill') {
    return Array.isArray(given) ? given.map(String).join(' / ') : String(given)
  }
  if (qu.type === 'order') {
    return (given as string[]).map(id => optionText(qu, id)).join(' → ')
  }
  if (Array.isArray(given)) return given.map(id => optionText(qu, id)).join(', ')
  return optionText(qu, String(given))
}
/**
 * Текст правильного ответа для разбора. Для свободного ответа решает галочка
 * вопроса (ученик видит ответ только при ошибке и включённой галочке),
 * остальным типам хватает общего флага проверки. Учителю видно всё.
 */
function correctToShow(qu: QuizQuestion, res?: { correct: boolean, answer?: string }): string {
  if (qu.type === 'text' && !canEdit.value) {
    return !res?.correct && qu.revealOnWrong ? (res?.answer ?? '') : ''
  }
  return canSeeAnswers.value ? formatCorrect(qu) : (res?.answer ?? '')
}
function formatCorrect(qu: QuizQuestion): string {
  if (!canSeeAnswers.value) return 'скрыто'
  if (qu.type === 'text') return (qu.accepted ?? []).join(' / ')
  if (qu.type === 'fill') {
    return (qu.blanks ?? []).map((b, i) => `пропуск ${i + 1}: ${b.answers.join(' / ')}`).join('; ')
  }
  if (qu.type === 'order') {
    const order = qu.correctOrder ?? []
    return order.map(id => optionText(qu, id)).join(' → ')
  }
  return correctIds(qu).map(id => optionText(qu, id)).join(', ')
}
const canSeeAnswers = computed(() => {
  // учитель видит ответы всегда; ученику — по флагу квиза, и только после попытки
  if (canEdit.value) return true
  return !!quiz.value?.showAnswers && !!lastResult.value
})

// --- отправка ---
const submitting = ref(false)
const submitError = ref('')
const lastResult = ref<{ attempt: QuizAttempt, results: Record<string, { correct: boolean, score: number }> } | null>(null)

async function submit() {
  submitting.value = true
  submitError.value = ''
  try {
    lastResult.value = await $fetch(`${quizUrl.value}/attempts`, {
      method: 'POST',
      body: { answers: { ...answers } },
    })
    emit('submitted')
    await loadAttempts()
  } catch (e) {
    submitError.value = errText(e, 'Не удалось отправить ответы')
  } finally {
    submitting.value = false
  }
}

// --- история попыток (для ученика — только свои) ---
const { data: attemptsData, refresh: loadAttempts } = useLazyFetch<{ attempts: { username: string, attempts: QuizAttempt[] }[] }>(
  () => `${quizUrl.value}/attempts`,
)
const mine = computed(() =>
  (attemptsData.value?.attempts ?? []).find(a => a.username === myUsername.value)?.attempts ?? [],
)

const showReview = ref(false)
const reviewedAttempt = ref<QuizAttempt | null>(null)

function retry() {
  for (const k of Object.keys(answers)) answers[k] = undefined
  lastResult.value = null
  showReview.value = false
  reviewedAttempt.value = null
}

function typeHint(qu: QuizQuestion): string {
  switch (qu.type) {
    case 'single': return 'Выберите один ответ'
    case 'truefalse': return 'Выберите: верно или неверно'
    case 'multi': return 'Выберите один или несколько ответов'
    case 'fill': return 'Впишите пропущенные слова в поля'
    case 'text': return 'Напишите ответ'
    case 'order': return 'Расставьте элементы в правильном порядке: нажимайте на них в нужной последовательности'
    default: return ''
  }
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <BaseModal
    :title="quiz?.title ?? 'Проверка'"
    size="xl"
    fullscreen
    @close="emit('close')"
  >
    <div v-if="loading && !quiz" class="muted p-5">Загрузка…</div>
    <div v-else-if="loadError" class="error p-5">Проверка не найдена</div>
    <div v-else-if="quiz" class="flex flex-col h-full min-h-0">
      <p class="muted m-0 mb-2-5">
        {{ quiz.questions.length }} вопросов · {{ quiz.questions.reduce((s, q) => s + q.points, 0) }} баллов
      </p>

      <div class="flex-1 min-h-0 overflow-y-auto pr-1-5">
        <!-- Результат последней попытки -->
        <div v-if="lastResult" class="border border-line rounded-card p-5">
          <h2>Результат: {{ lastResult.attempt.score }}/{{ lastResult.attempt.total }}</h2>
          <div>
            <div
              v-for="(qu, qi) in quiz.questions"
              :key="qu.id"
              class="quiz-review-q py-2-5 border-b border-b-line"
              :class="canSeeAnswers ? { ok: lastResult.results[qu.id]?.correct, bad: !lastResult.results[qu.id]?.correct } : {}"
            >
              <p class="m-0 mb-1">
                <b>{{ qi + 1 }}.</b>
                <!-- eslint-disable-next-line vue/no-v-html -- promptHtml санитизирован сервером -->
                <span v-html="qu.promptHtml ?? qu.prompt" />
                <span class="muted"> ({{ qu.points }} б.)</span>
              </p>
              <p class="m-0 text-md">
                Ваш ответ: <b>{{ formatGiven(qu, lastResult.attempt.answers[qu.id]) }}</b>
                <template v-if="correctToShow(qu, lastResult.results[qu.id])">
                  · Правильно: <b>{{ correctToShow(qu, lastResult.results[qu.id]) }}</b>
                </template>
                <span v-if="canSeeAnswers" class="muted"> · {{ lastResult.results[qu.id]?.score ?? 0 }} б.</span>
              </p>
            </div>
          </div>
          <div class="mt-3-5">
            <button class="primary" @click="retry">Пройти ещё раз</button>
          </div>
        </div>

        <!-- Форма прохождения -->
        <form v-else class="flex flex-col gap-5" @submit.prevent="submit">
          <div v-for="qu in quiz.questions" :key="qu.id" class="relative border border-line rounded-card bg-card pt-1-5 px-4 pb-3-5">
            <p class="m-0 mb-2-5 font-semibold pr-14">
              <!-- eslint-disable-next-line vue/no-v-html -- promptHtml санитизирован сервером -->
              <span v-html="qu.promptHtml ?? qu.prompt" />
            </p>
            <span class="absolute top-0 right-0 py-1 pr-3 pl-3-5 rounded-tr-field rounded-bl-field bg-bg-soft text-xs text-muted whitespace-nowrap">{{ qu.points }} б.</span>
            <p class="muted mt-1-5 mb-2-5 text-sm">{{ typeHint(qu) }}</p>

            <!-- single / truefalse -->
            <template v-if="qu.type === 'single' || qu.type === 'truefalse'">
              <label v-for="opt in qu.options" :key="opt.id" class="flex items-center gap-2 py-1-5 cursor-pointer">
                <input v-model="answers[qu.id]" type="radio" :name="qu.id" :value="opt.id">
                {{ opt.text }}
              </label>
            </template>

            <!-- multi -->
            <template v-else-if="qu.type === 'multi'">
              <label v-for="opt in qu.options" :key="opt.id" class="flex items-center gap-2 py-1-5 cursor-pointer">
                <input
                  type="checkbox"
                  :checked="Array.isArray(answers[qu.id]) && (answers[qu.id] as string[]).includes(opt.id)"
                  @change="(($event.target as HTMLInputElement).checked
                    ? (answers[qu.id] = [...(Array.isArray(answers[qu.id]) ? answers[qu.id] as string[] : []), opt.id])
                    : (answers[qu.id] = (Array.isArray(answers[qu.id]) ? answers[qu.id] as string[] : []).filter(x => x !== opt.id)))"
                >
                {{ opt.text }}
              </label>
            </template>

            <!-- fill -->
            <template v-else-if="qu.type === 'fill'">
              <div class="flex flex-wrap items-center gap-1 leading-[2]">
                <template v-for="(seg, si) in fillSegments(qu)" :key="si">
                  <!-- eslint-disable-next-line vue/no-v-html -- promptHtml санитизирован сервером -->
                  <span v-if="seg.html" v-html="seg.html" />
                  <input
                    v-else
                    class="min-w-[120px] border border-line rounded-control bg-transparent [font:inherit] text-inherit px-2-5 py-1"
                    :placeholder="`Пропуск ${seg.blank}`"
                    :value="fillAnswer(qu, seg.blank)"
                    @input="setFillAnswer(qu, seg.blank, ($event.target as HTMLInputElement).value)"
                  >
                </template>
              </div>
            </template>

            <!-- text: свободный ответ -->
            <template v-else-if="qu.type === 'text'">
              <textarea
                class="w-full resize-y [font:inherit] p-2 border border-line rounded-control bg-transparent text-inherit min-h-20"
                rows="4"
                placeholder="Ваш ответ…"
                :value="typeof answers[qu.id] === 'string' ? answers[qu.id] as string : ''"
                @input="answers[qu.id] = ($event.target as HTMLTextAreaElement).value"
              />
            </template>

            <!-- order: пул невыбранных + список в порядке выбора -->
            <template v-else>
              <div v-if="orderAnswer(qu).length" class="m-0 mb-2 flex flex-col gap-1-5">
                <div v-for="(itemId, idx) in orderAnswer(qu)" :key="itemId" class="flex items-center gap-2 border border-line rounded-control px-2-5 py-1-5">
                  <span class="w-[22px] h-[22px] rounded-full bg-line inline-flex items-center justify-center text-xs shrink-0">{{ idx + 1 }}</span>
                  {{ optionText(qu, itemId) }}
                  <span class="ml-auto inline-flex">
                    <IconBtn icon="lucide:arrow-up" label="Выше" :disabled="idx === 0" @click="moveOrderItem(qu, itemId, -1)" />
                    <IconBtn icon="lucide:arrow-down" label="Ниже" :disabled="idx === orderAnswer(qu).length - 1" @click="moveOrderItem(qu, itemId, 1)" />
                    <IconBtn icon="lucide:x" label="Убрать" @click="answers[qu.id] = orderAnswer(qu).filter(x => x !== itemId)" />
                  </span>
                </div>
              </div>
              <div class="flex flex-wrap gap-1-5 items-center">
                <button
                  v-for="item in (orderPools[qu.id] ?? []).filter(i => !orderAnswer(qu).includes(i.id))"
                  :key="item.id"
                  type="button"
                  class="border border-dashed border-line rounded-card bg-transparent text-inherit cursor-pointer text-sm px-3 py-1-5 hover:border-accent"
                  @click="answers[qu.id] = [...orderAnswer(qu), item.id]"
                >{{ item.text }}</button>
                <span v-if="!(orderPools[qu.id] ?? []).some(i => !orderAnswer(qu).includes(i.id))" class="muted">
                  Все элементы расставлены
                </span>
              </div>
            </template>
          </div>

          <p v-if="submitError" class="error">{{ submitError }}</p>
          <button type="submit" class="primary" :disabled="submitting">
            {{ submitting ? 'Проверяю…' : 'Проверить' }}
          </button>
        </form>

        <!-- История попыток -->
        <section v-if="mine.length" class="mt-7 border-t border-t-line pt-3-5">
          <h2 class="text-xl m-0 mb-2">Мои попытки</h2>
          <ul class="list-none m-0 p-0 flex flex-col gap-1">
            <li v-for="(a, i) in [...mine].reverse()" :key="i">
              <button class="linklike" @click="reviewedAttempt = a; showReview = true">
                Попытка {{ mine.length - i }}: {{ a.score }}/{{ a.total }} · {{ fmtDate(a.submittedAt) }}
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <!-- Разбор попытки -->
    <BaseModal
      v-if="showReview && reviewedAttempt && quiz"
      :title="`Разбор попытки · ${reviewedAttempt.score}/${reviewedAttempt.total}`"
      size="lg"
      fullscreen
      @close="showReview = false"
    >
      <div>
        <div
          v-for="(qu, qi) in quiz.questions"
          :key="qu.id"
          class="quiz-review-q py-2-5 border-b border-b-line"
          :class="{ ok: reviewedAttempt.results?.[qu.id]?.correct, bad: !reviewedAttempt.results?.[qu.id]?.correct }"
        >
          <p class="m-0 mb-1">
            <b>{{ qi + 1 }}.</b>
            <!-- eslint-disable-next-line vue/no-v-html -- promptHtml санитизирован сервером -->
            <span v-html="qu.promptHtml ?? qu.prompt" />
            <span class="muted"> ({{ qu.points }} б.)</span>
          </p>
          <p class="m-0 text-md">
            Ваш ответ: <b>{{ formatGiven(qu, reviewedAttempt.answers[qu.id]) }}</b>
            <template v-if="correctToShow(qu, reviewedAttempt.results?.[qu.id])">
              · Правильно: <b>{{ correctToShow(qu, reviewedAttempt.results?.[qu.id]) }}</b>
            </template>
          </p>
        </div>
      </div>
    </BaseModal>
  </BaseModal>
</template>
