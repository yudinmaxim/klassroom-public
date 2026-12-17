<script setup lang="ts">
import type { Quiz, QuizQuestion, QuizQuestionType } from '#shared/types'
import { errText } from '#shared/errors'

/** Конструктор проверки «Закрепление материала» — крупная модалка. */
const props = defineProps<{ slug: string, materialId: string, quizId: string | null }>()
const emit = defineEmits<{ saved: [], close: [] }>()

const loading = ref(true)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')

const title = ref('')
const showAnswers = ref(true)
const questions = ref<QuizQuestion[]>([])

const TYPE_LABELS: Record<QuizQuestionType, string> = {
  single: 'Один правильный',
  multi: 'Несколько правильных',
  truefalse: 'Верно / Неверно',
  fill: 'Пропуски в тексте',
  order: 'Порядок элементов',
  text: 'Свободный ответ',
}

let qCounter = 0
function newQuestionId() {
  return `q${Date.now().toString(36)}${(qCounter++).toString(36)}`
}
function newOptionId() {
  return `o${Date.now().toString(36)}${(qCounter++).toString(36)}`
}

function blankCount(prompt: string): number {
  let max = 0
  for (const m of prompt.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]))
  return max
}
/** Держим blanks.length = числу {{n}} в prompt. */
function syncBlanks(qu: QuizQuestion) {
  const n = blankCount(qu.prompt)
  qu.blanks = Array.from({ length: n }, (_, i) => qu.blanks?.[i] ?? { answers: [''] })
}

function resetForType(qu: QuizQuestion) {
  qu.options = undefined
  qu.correct = undefined
  qu.blanks = undefined
  qu.items = undefined
  qu.correctOrder = undefined
  if (qu.type === 'single' || qu.type === 'multi' || qu.type === 'truefalse') {
    qu.options = qu.type === 'truefalse'
      ? [{ id: newOptionId(), text: 'Верно' }, { id: newOptionId(), text: 'Неверно' }]
      : [{ id: newOptionId(), text: '' }, { id: newOptionId(), text: '' }]
    qu.correct = qu.type === 'multi' ? [] : undefined
  }
  qu.accepted = undefined
  if (qu.type === 'fill') qu.blanks = []
  if (qu.type === 'text') qu.accepted = ['']
  if (qu.type === 'order') {
    qu.items = [{ id: newOptionId(), text: '' }, { id: newOptionId(), text: '' }]
    qu.correctOrder = []
  }
}

// --- картинки в тексте вопроса: вложения темы ---
const promptAttachments = ref<string[]>([])
const uploadError = ref('')
function promptAttachmentUrl(name: string): string {
  return `/api/courses/${props.slug}/topics/${props.materialId}/attachments/${encodeURIComponent(name)}`
}
async function uploadPromptFiles(files: File[]): Promise<string[]> {
  uploadError.value = ''
  const names: string[] = []
  for (const f of files) {
    const fd = new FormData()
    fd.append('file', f)
    try {
      await $fetch(`/api/courses/${props.slug}/topics/${props.materialId}/attachments`, {
        method: 'POST',
        body: fd,
      })
      names.push(f.name)
      if (!promptAttachments.value.includes(f.name)) promptAttachments.value.push(f.name)
    } catch (e) {
      uploadError.value = errText(e, 'Не удалось загрузить файл')
    }
  }
  return names
}

const listEl = ref<HTMLElement | null>(null)

async function addQuestion(type: QuizQuestionType) {
  const qu: QuizQuestion = { id: newQuestionId(), type, prompt: '', points: 1 }
  resetForType(qu)
  questions.value.push(qu)
  await nextTick()
  listEl.value?.lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function removeQuestion(i: number) {
  questions.value.splice(i, 1)
}

function questionCards(): HTMLElement[] {
  return [...(listEl.value?.children ?? [])] as HTMLElement[]
}

/** Перемещение вопроса с FLIP-анимацией: карточки «переезжают» на новые места. */
async function moveQuestion(i: number, dir: -1 | 1) {
  const j = i + dir
  if (j < 0 || j >= questions.value.length) return
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const before = new Map<HTMLElement, number>()
  for (const el of questionCards()) before.set(el, el.getBoundingClientRect().top)
  const [q] = questions.value.splice(i, 1)
  questions.value.splice(j, 0, q!)
  await nextTick()
  for (const el of questionCards()) {
    const first = before.get(el)
    if (first == null || reduced) continue
    const dy = first - el.getBoundingClientRect().top
    if (!dy) continue
    el.style.transition = 'none'
    el.style.transform = `translateY(${dy}px)`
    void el.offsetHeight // reflow: инвертированный кадр обязан попасть в стиль
    el.style.transition = 'transform 0.25s ease'
    el.style.transform = ''
  }
  // докрутка — после завершения FLIP, чтобы скролл не спорил с анимацией
  setTimeout(() => {
    questionCards()[j]?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' })
  }, reduced ? 0 : 260)
}

function addOption(qu: QuizQuestion) {
  qu.options?.push({ id: newOptionId(), text: '' })
}
function removeOption(qu: QuizQuestion, i: number) {
  const opt = qu.options?.[i]
  qu.options?.splice(i, 1)
  if (!opt) return
  if (qu.type === 'multi' && Array.isArray(qu.correct)) {
    qu.correct = qu.correct.filter(id => id !== opt.id)
  } else if (qu.correct === opt.id) {
    qu.correct = undefined
  }
}
function isCorrect(qu: QuizQuestion, optId: string): boolean {
  if (qu.type === 'multi') return Array.isArray(qu.correct) && qu.correct.includes(optId)
  return qu.correct === optId
}

// Навигация по полям ответов: Tab/Shift+Tab и стрелки вверх/вниз
function focusSiblingOption(el: HTMLElement, dir: -1 | 1): boolean {
  const row = el.closest('[data-option-row]')
  const rows = row?.parentElement
    ? [...row.parentElement.querySelectorAll<HTMLElement>(':scope > [data-option-row]')]
    : []
  const target = rows[rows.indexOf(row!) + dir]
    ?.querySelector<HTMLInputElement>('[data-option-text]')
  if (!target) return false
  target.focus()
  target.select()
  return true
}
function onOptionKeydown(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  const dir = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1
    : e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1
    : 0
  if (dir && focusSiblingOption(el, dir)) e.preventDefault()
}
function toggleCorrect(qu: QuizQuestion, optId: string, checked: boolean) {
  if (qu.type === 'multi') {
    const cur = Array.isArray(qu.correct) ? [...qu.correct] : []
    qu.correct = checked ? [...cur, optId] : cur.filter(id => id !== optId)
  } else {
    qu.correct = checked ? optId : undefined
  }
}

/** fill: ответы пропуска — строки через запятую → массив. */
function blankAnswers(qu: QuizQuestion, i: number): string {
  return (qu.blanks?.[i]?.answers ?? []).join(', ')
}
function setBlankAnswers(qu: QuizQuestion, i: number, v: string) {
  syncBlanks(qu)
  qu.blanks![i]!.answers = v.split(',').map(s => s.trim()).filter(Boolean)
}

/** order: items в правильном порядке (учитель перечисляет верно). */
function syncOrder(qu: QuizQuestion) {
  qu.correctOrder = (qu.items ?? []).map(it => it.id)
}

/** Есть ли у вопроса всё для проверки. */
function answerReady(q: QuizQuestion): boolean {
  if (q.type === 'fill') return blankCount(q.prompt) > 0 && (q.blanks ?? []).every(b => b.answers.length > 0)
  if (q.type === 'text') return (q.accepted ?? []).some(a => a.trim())
  if (q.type === 'order') return (q.items ?? []).filter(i => i.text.trim()).length >= 2
  return (q.options ?? []).filter(o => o.text.trim()).length >= 2
    && (q.type === 'multi' ? (Array.isArray(q.correct) ? q.correct.length > 0 : false) : !!q.correct)
}

const canSave = computed(() =>
  title.value.trim().length > 0
  && questions.value.length > 0
  && questions.value.every(q => q.prompt.trim().length > 0 && q.points > 0 && answerReady(q)),
)

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    // чистим пустые варианты/элементы перед отправкой
    const clean = questions.value.map(q => {
      const out: QuizQuestion = { ...q }
      if (out.options) out.options = out.options.filter(o => o.text.trim())
      if (out.items) {
        out.items = out.items.filter(i => i.text.trim())
        out.correctOrder = out.items.map(i => i.id)
      }
      if (out.blanks) {
        out.blanks = out.blanks.map(b => ({ answers: b.answers.filter(a => a.trim()) }))
      }
      if (out.accepted) out.accepted = out.accepted.map(a => a.trim()).filter(Boolean)
      return out
    })
    const body = { title: title.value.trim(), showAnswers: showAnswers.value, questions: clean }
    if (props.quizId) {
      await $fetch(`/api/courses/${props.slug}/topics/${props.materialId}/quizzes/${props.quizId}`, {
        method: 'PATCH',
        body,
      })
    } else {
      await $fetch(`/api/courses/${props.slug}/topics/${props.materialId}/quizzes`, {
        method: 'POST',
        body,
      })
    }
    emit('saved')
  } catch (e) {
    saveError.value = errText(e, 'Не удалось сохранить проверку')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    const { material } = await $fetch<{ material: { payload?: { attachments?: string[] } } }>(
      `/api/courses/${props.slug}/topics/${props.materialId}`,
    )
    promptAttachments.value = material.payload?.attachments ?? []
  } catch { /* вложения не критичны для редактирования */ }
  try {
    if (props.quizId) {
      const { quiz } = await $fetch<{ quiz: Quiz }>(
        `/api/courses/${props.slug}/topics/${props.materialId}/quizzes/${props.quizId}`,
      )
      title.value = quiz.title
      showAnswers.value = quiz.showAnswers
      questions.value = quiz.questions.map(q => ({ ...q }))
    }
  } catch (e) {
    loadError.value = errText(e, 'Не удалось загрузить проверку')
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <BaseModal
    title="Конструктор проверки"
    size="xl"
    fullscreen
    @close="emit('close')"
  >
    <div v-if="loading" class="muted p-5">Загрузка…</div>
    <div v-else-if="loadError" class="error p-5">{{ loadError }}</div>
    <div v-else class="flex flex-col h-full min-h-0">
      <div class="flex items-center gap-6 px-1 py-3 border-b border-b-line max-md:flex-col max-md:items-stretch max-md:gap-2">
        <label class="flex-[0_1_480px] flex flex-col gap-1 text-sm max-md:flex-none">
          Название проверки
          <input v-model="title" maxlength="120" placeholder="Например: Проверка по теме">
        </label>
        <!-- чекбокс центрируем по полю ввода (40px), а не по всему label+input блоку -->
        <label class="check flex items-center gap-1-5 text-sm whitespace-nowrap shrink-0 self-end pb-2-5 max-md:self-start max-md:pb-0 max-md:whitespace-normal">
          <input v-model="showAnswers" type="checkbox">
          Показывать правильные ответы после проверки
        </label>
      </div>

      <div ref="listEl" class="flex-1 overflow-y-auto px-0-5 py-2-5 flex flex-col gap-3">
        <div v-for="(qu, qi) in questions" :key="qu.id" class="border border-line rounded-field px-3 py-2-5 scroll-mt-2">
          <div class="flex flex-wrap items-center gap-x-2-5 gap-y-1-5 mb-2">
            <span class="font-semibold text-sm">Вопрос {{ qi + 1 }}</span>
            <SelectMenu
              v-model="qu.type"
              :options="Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))"
              label="Тип вопроса"
              class="max-w-full"
              @change="resetForType(qu)"
            />
            <label class="text-sm flex items-center gap-1">Баллы <input v-model.number="qu.points" type="number" min="0.5" step="0.5" class="w-[64px]"></label>
            <span class="ml-auto flex gap-0-5">
              <IconBtn icon="lucide:arrow-up" label="Выше" :disabled="qi === 0" @click="moveQuestion(qi, -1)" />
              <IconBtn icon="lucide:arrow-down" label="Ниже" :disabled="qi === questions.length - 1" @click="moveQuestion(qi, 1)" />
              <IconBtn icon="lucide:trash-2" label="Удалить вопрос" danger @click="removeQuestion(qi)" />
            </span>
          </div>

          <!-- для свободного ответа — полноценный MD-редактор с загрузкой картинок -->
          <MdEditorField
            v-if="qu.type === 'text'"
            v-model="qu.prompt"
            :attachments="promptAttachments"
            :on-os-files="uploadPromptFiles"
            :attachment-url="promptAttachmentUrl"
            compact
          />
          <textarea
            v-else
            v-model="qu.prompt"
            class="w-full resize-y [font:inherit] p-2 border border-line rounded-control bg-transparent text-inherit min-h-14"
            rows="2"
            :placeholder="qu.type === 'fill' ? 'Текст вопроса. Пропуски — {{1}}, {{2}}…' : 'Текст вопроса (markdown)'"
            @input="qu.type === 'fill' && syncBlanks(qu)"
          />
          <p v-if="['single', 'multi', 'truefalse'].includes(qu.type)" class="muted mt-1-5 mb-0 text-xs">
            Укажите правильные ответы, используя контроллы слева от вариантов.
            Tab или стрелки ↑↓ — переход между полями ответов.
          </p>

          <!-- single / multi / truefalse -->
          <div v-if="['single', 'multi', 'truefalse'].includes(qu.type)" class="mt-2-5 flex flex-col gap-1-5">
            <div v-for="(opt, oi) in qu.options" :key="opt.id" class="flex items-center gap-2" data-option-row>
              <input
                :type="qu.type === 'multi' ? 'checkbox' : 'radio'"
                :name="`q-${qu.id}`"
                :checked="isCorrect(qu, opt.id)"
                @change="toggleCorrect(qu, opt.id, ($event.target as HTMLInputElement).checked)"
              >
              <input v-model="opt.text" class="flex-1" placeholder="Вариант ответа" data-option-text @keydown="onOptionKeydown">
              <IconBtn icon="lucide:x" label="Убрать вариант" @click="removeOption(qu, oi)" />
            </div>
            <button v-if="qu.type !== 'truefalse'" class="text-xs px-2-5 py-1-5 border border-dashed border-line rounded-control bg-transparent text-inherit cursor-pointer hover:border-accent" @click="addOption(qu)">+ вариант</button>
          </div>

          <!-- fill -->
          <div v-else-if="qu.type === 'fill'" class="mt-2-5 flex flex-col gap-1-5">
            <p v-if="!blankCount(qu.prompt)" class="muted my-1">
              Добавьте в текст пропуски вида {{ '{' }}{{ '{' }}1{{ '}' }}{{ '}' }}, {{ '{' }}{{ '{' }}2{{ '}' }}{{ '}' }}…
            </p>
            <label v-for="(b, bi) in qu.blanks ?? []" :key="bi" class="flex flex-col gap-1 text-sm">
              Пропуск {{ bi + 1 }} — принимаемые ответы (через запятую)
              <input :value="blankAnswers(qu, bi)" placeholder="ответ, ещё ответ" @input="setBlankAnswers(qu, bi, ($event.target as HTMLInputElement).value)">
            </label>
          </div>

          <!-- text: принимаемые ответы -->
          <div v-else-if="qu.type === 'text'" class="mt-2-5 flex flex-col gap-1-5">
            <label class="flex flex-col gap-1 text-sm">
              Принимаемые ответы (через запятую)
              <input
                :value="(qu.accepted ?? []).join(', ')"
                placeholder="ответ, ещё ответ"
                @input="qu.accepted = ($event.target as HTMLInputElement).value.split(',').map(s => s.trim()).filter(Boolean)"
              >
            </label>
            <p class="muted m-0 text-xs">Сравнение без учёта регистра и лишних пробелов.</p>
            <label class="check flex items-center gap-1-5 text-sm">
              <input v-model="qu.revealOnWrong" type="checkbox">
              Показывать ответ при неправильном ответе
            </label>
            <p v-if="uploadError" class="error m-0">{{ uploadError }}</p>
          </div>

          <!-- order -->
          <div v-else class="mt-2-5 flex flex-col gap-1-5">
            <p class="muted my-1">Перечислите элементы в правильном порядке — ученик увидит их перемешанными.</p>
            <div v-for="(it, ii) in qu.items" :key="it.id" class="flex items-center gap-2" data-option-row>
              <span class="w-[22px] h-[22px] rounded-full bg-line inline-flex items-center justify-center text-xs shrink-0">{{ ii + 1 }}</span>
              <input v-model="it.text" class="flex-1" placeholder="Элемент" data-option-text @keydown="onOptionKeydown">
              <IconBtn icon="lucide:x" label="Убрать элемент" @click="qu.items?.splice(ii, 1); syncOrder(qu)" />
            </div>
            <div>
              <button class="text-xs px-2-5 py-1-5 border border-dashed border-line rounded-control bg-transparent text-inherit cursor-pointer hover:border-accent" @click="qu.items?.push({ id: newOptionId(), text: '' }); syncOrder(qu)">+ элемент</button>
            </div>
          </div>
        </div>
      </div>

      <div class="flex items-center flex-wrap gap-1-5 px-0-5 py-2-5 border-t border-t-line">
        <span class="muted mr-2">Добавить вопрос:</span>
        <button v-for="(label, t) in TYPE_LABELS" :key="t" class="text-xs px-2-5 py-1-5 border border-dashed border-line rounded-control bg-transparent text-inherit cursor-pointer hover:border-accent" @click="addQuestion(t)">{{ label }}</button>
      </div>

      <p v-if="saveError" class="error">{{ saveError }}</p>
    </div>

    <template #foot>
      <button @click="emit('close')">Отмена</button>
      <button :disabled="saving || !canSave" class="primary" @click="save">
        {{ saving ? 'Сохраняю…' : 'Сохранить' }}
      </button>
    </template>
  </BaseModal>
</template>
