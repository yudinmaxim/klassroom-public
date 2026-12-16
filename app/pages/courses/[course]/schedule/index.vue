<script setup lang="ts">
import type { CourseSchedule, ScheduleRepeat, ScheduleSlot } from '#shared/types'
import { PUBLIC_GROUP } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { useCourseGroups } from '~/composables/useCourseGroups'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const slug = computed(() => course.value?.slug ?? '')
const canManage = computed(() => Boolean(coursePageData.value?.canManageSchedule))

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Расписание' }]
    : [{ label: 'Курсы', to: '/' }]
})

const route = useRoute()
const router = useRouter()

const { data } = await useFetch<CourseSchedule>(
  `/api/courses/${slug.value}/schedule`,
  { key: `schedule-${slug.value}` },
)
const slots = computed(() => data.value?.slots ?? [])

const { groups, groupTitle } = useCourseGroups(slug)

// --- вид и фильтр ---
const view = ref<'month' | 'week'>('month')
const cursor = ref(new Date())
/** 'all' — все слоты; id группы — расписание «глазами» этой группы (public + её слоты). */
const filterGroup = ref('all')

const WEEKDAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

const REPEAT_OPTIONS: { value: ScheduleRepeat, label: string }[] = [
  { value: 'once', label: 'Разово' },
  { value: 'daily', label: 'Каждый день' },
  { value: 'weekly', label: 'Раз в неделю' },
]
const REPEAT_LABEL: Record<ScheduleRepeat, string> = {
  once: 'разово',
  daily: 'ежедневно',
  weekly: 'еженедельно',
}
/** Палитра цвета слота — ключи совпадают с .sch-slot.c-* в стилях. */
const COLOR_OPTIONS = [
  { value: '', label: 'Без цвета' },
  { value: 'blue', label: 'Синий' },
  { value: 'green', label: 'Зелёный' },
  { value: 'amber', label: 'Янтарный' },
  { value: 'red', label: 'Красный' },
  { value: 'violet', label: 'Фиолетовый' },
  { value: 'gray', label: 'Серый' },
] as const
function slotColorClass(s: ScheduleSlot): string {
  return `c-${s.color ?? 'none'}`
}
function repeatOf(s: ScheduleSlot): ScheduleRepeat {
  return s.repeat ?? 'weekly'
}
function repeatLabel(s: ScheduleSlot): string {
  return REPEAT_LABEL[repeatOf(s)]
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}
function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}
/** 1 = пн … 7 = вс — совпадает с ScheduleSlot.weekday. */
function weekdayOf(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1
}
function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
}
const today = startOfDay(new Date())

function slotVisible(s: ScheduleSlot): boolean {
  if (filterGroup.value === 'all') return true
  return s.groups.includes(PUBLIC_GROUP) || s.groups.includes(filterGroup.value)
}
function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** Попадает ли слот на конкретную дату с учётом повторяемости. */
function slotMatchesDate(s: ScheduleSlot, d: Date): boolean {
  switch (repeatOf(s)) {
    case 'once': return s.date === isoDay(d)
    case 'daily': return true
    default: return s.weekday === weekdayOf(d)
  }
}
function slotsOn(date: Date): ScheduleSlot[] {
  return slots.value
    .filter(s => slotMatchesDate(s, date) && slotVisible(s))
    .sort((a, b) => a.time.localeCompare(b.time))
}

// --- месяц ---
const monthCells = computed(() => {
  const first = new Date(cursor.value.getFullYear(), cursor.value.getMonth(), 1)
  const start = addDays(first, -(weekdayOf(first) - 1))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
})
const monthTitle = computed(() =>
  cursor.value.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }),
)

// --- неделя (пн–вс) ---
const weekDays = computed(() => {
  const mon = addDays(startOfDay(cursor.value), -(weekdayOf(cursor.value) - 1))
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i))
})
const weekTitle = computed(() => {
  const [a, b] = [weekDays.value[0], weekDays.value[6]]
  const fa = a.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
  const fb = b.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${fa} – ${fb}`
})

function shift(dir: -1 | 1) {
  if (view.value === 'month') {
    cursor.value = new Date(cursor.value.getFullYear(), cursor.value.getMonth() + dir, 1)
  } else {
    cursor.value = addDays(cursor.value, dir * 7)
  }
}
function goToday() {
  cursor.value = new Date()
}

const MONTH_VISIBLE = 3
function monthSlots(date: Date): ScheduleSlot[] {
  return slotsOn(date)
}
function monthOverflow(date: Date): number {
  return Math.max(0, slotsOn(date).length - MONTH_VISIBLE)
}

/** Тон слота по дате вхождения: прошлое — серое, сегодня — сочное, будущее — обычное. */
function dayToneClass(d: Date): string {
  const sd = startOfDay(d)
  if (sd.getTime() === today.getTime()) return 'is-today'
  if (sd < today) return 'is-past'
  return ''
}

// --- модалка дня: все слоты выбранной даты (?day=YYYY-MM-DD) ---
const dayModal = useRouteModal('day')
const dayModalDate = computed<Date | null>(() => {
  const v = dayModal.routeValue.value
  if (!v) return null
  const d = new Date(`${v}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d
})
const dayModalSlots = computed(() =>
  dayModalDate.value ? slotsOn(dayModalDate.value) : [],
)
const dayModalTitle = computed(() =>
  dayModalDate.value
    ? dayModalDate.value.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
    : '',
)
function openDay(d: Date) {
  void dayModal.open(isoDay(d))
}
async function editFromDay(s: ScheduleSlot) {
  // меняем query одной заменой: день → редактор слота (без лишней записи)
  const { day: _d, ...rest } = route.query
  await router.replace({ query: { ...rest, slot: s.id } })
}

function slotTitle(s: ScheduleSlot): string {
  const parts = [repeatLabel(s), `${s.time}, ${s.durationMin} мин`]
  if (s.note) parts.push(s.note)
  if (!s.groups.includes(PUBLIC_GROUP) && s.groups.length) {
    parts.push(`группы: ${s.groups.map(groupTitle).join(', ')}`)
  }
  return parts.join(' · ')
}

// --- редактор слота (?slot=<id|new>) ---
const slotModal = useRouteModal('slot')
const editorOpen = computed(() => slotModal.routeValue.value !== null)
const editing = computed<ScheduleSlot | null>(() => {
  const v = slotModal.routeValue.value
  if (!v || v === 'new') return null
  return slots.value.find(s => s.id === v) ?? null
})
const form = ref({
  repeat: 'weekly' as ScheduleRepeat,
  weekday: 1,
  date: '',
  time: '18:00',
  durationMin: 60,
  groups: [PUBLIC_GROUP] as string[],
  color: '',
  note: '',
})
const formError = ref('')
const formBusy = ref(false)

function fillForm(s: ScheduleSlot | null, weekday = weekdayOf(new Date())) {
  form.value = s
    ? {
        repeat: repeatOf(s),
        weekday: s.weekday ?? 1,
        date: s.date ?? isoDay(new Date()),
        time: s.time,
        durationMin: s.durationMin,
        groups: [...s.groups],
        color: s.color ?? '',
        note: s.note ?? '',
      }
    : {
        repeat: 'weekly',
        weekday,
        date: isoDay(new Date()),
        time: '18:00',
        durationMin: 60,
        groups: [PUBLIC_GROUP],
        color: '',
        note: '',
      }
  formError.value = ''
}

// наполнение формы при открытии/смене записи (deep-link: slots уже загружены)
watch(() => slotModal.routeValue.value, (v) => {
  if (!v) return
  fillForm(v === 'new' ? null : slots.value.find(s => s.id === v) ?? null)
}, { immediate: true })

function openCreate() {
  void slotModal.open('new')
}
function openEdit(s: ScheduleSlot) {
  void slotModal.open(s.id)
}

async function persistSlots(next: ScheduleSlot[]) {
  const res = await $fetch<CourseSchedule>(`/api/courses/${slug.value}/schedule`, {
    method: 'PUT',
    body: {
      slots: next.map(s => ({
        id: s.id,
        repeat: repeatOf(s),
        weekday: s.weekday,
        date: s.date,
        time: s.time,
        durationMin: s.durationMin,
        groups: s.groups,
        color: s.color || undefined,
        note: s.note || undefined,
      })),
    },
  })
  data.value = res
}

async function saveSlot() {
  if (formBusy.value) return
  formBusy.value = true
  formError.value = ''
  const draft: ScheduleSlot = {
    id: editing.value?.id ?? `tmp-${Date.now().toString(36)}`,
    repeat: form.value.repeat,
    ...(form.value.repeat === 'weekly' ? { weekday: form.value.weekday } : {}),
    ...(form.value.repeat === 'once' ? { date: form.value.date } : {}),
    time: form.value.time,
    durationMin: form.value.durationMin,
    groups: form.value.groups.length ? [...form.value.groups] : [],
    ...(form.value.color ? { color: form.value.color } : {}),
    ...(form.value.note.trim() ? { note: form.value.note.trim() } : {}),
  }
  const next = editing.value
    ? slots.value.map(s => (s.id === editing.value!.id ? draft : s))
    : [...slots.value, draft]
  try {
    await persistSlots(next)
    void slotModal.close()
  } catch (e) {
    formError.value = errText(e, 'Не удалось сохранить слот')
  } finally {
    formBusy.value = false
  }
}

async function deleteSlot() {
  const s = editing.value
  if (!s || formBusy.value) return
  formBusy.value = true
  formError.value = ''
  try {
    await persistSlots(slots.value.filter(x => x.id !== s.id))
    void slotModal.close()
  } catch (e) {
    formError.value = errText(e, 'Не удалось удалить слот')
  } finally {
    formBusy.value = false
  }
}
</script>

<template>
  <div class="course-page">
    <div class="course-content">
      <div class="card">
        <SectionHead stack>
          Расписание
          <template #actions>
            <div class="row gap-2 flex-wrap">
              <div class="flex gap-1-5">
                <button
                  class="small h-10 px-4 text-sm"
                  :class="{ secondary: view !== 'month' }"
                  @click="view = 'month'"
                >
                  Месяц
                </button>
                <button
                  class="small h-10 px-4 text-sm"
                  :class="{ secondary: view !== 'week' }"
                  @click="view = 'week'"
                >
                  Неделя
                </button>
              </div>
              <select
                class="h-10 text-sm max-w-[200px]"
                aria-label="Фильтр по группе"
                :value="filterGroup"
                @change="filterGroup = ($event.target as HTMLSelectElement).value"
              >
                <option value="all">Все группы</option>
                <option v-for="g in groups ?? []" :key="g.id" :value="g.id">{{ g.title }}</option>
              </select>
              <IconBtn
                v-if="canManage"
                icon="lucide:plus"
                label="Добавить слот"
                @click="openCreate()"
              />
            </div>
          </template>
        </SectionHead>

        <div class="row mt-3">
          <IconBtn icon="lucide:chevron-left" label="Назад" @click="shift(-1)" />
          <strong class="text-lg">{{ view === 'month' ? monthTitle : weekTitle }}</strong>
          <IconBtn icon="lucide:chevron-right" label="Вперёд" @click="shift(1)" />
          <button class="small secondary" @click="goToday">Сегодня</button>
        </div>

        <p v-if="!slots.length" class="muted mt-3">
          Слотов пока нет{{ canManage ? ' — добавьте первый кнопкой «+»' : '' }}.
        </p>

        <!-- месяц -->
        <div v-if="view === 'month'" class="overflow-x-auto mt-3">
          <div class="grid grid-cols-[repeat(7,minmax(110px,1fr))] min-w-[800px] border border-line rounded-card overflow-hidden">
            <div v-for="w in WEEKDAY_NAMES" :key="w" class="px-2-5 py-2 text-xs font-semibold text-muted bg-bg-soft border-b border-b-line">{{ w }}</div>
            <div
              v-for="d in monthCells"
              :key="d.toISOString()"
              class="sch-cell group min-h-[96px] p-1-5 border-r border-r-line border-b border-b-line flex flex-col gap-1"
              :class="{ 'is-out': d.getMonth() !== cursor.getMonth(), 'is-today': isSameDay(d, today) }"
            >
              <span class="sch-day-num text-sm font-semibold self-end min-w-[1.4em] text-center rounded-pill px-1">{{ d.getDate() }}</span>
              <template v-for="s in monthSlots(d).slice(0, MONTH_VISIBLE)" :key="s.id">
                <button
                  v-if="canManage"
                  type="button"
                  class="sch-slot"
                  :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                  :title="slotTitle(s)"
                  @click="openEdit(s)"
                >
                  <span class="text-xs font-semibold">{{ s.time }}</span>
                  <span v-if="s.note" class="text-muted truncate max-w-full">{{ s.note }}</span>
                </button>
                <span
                  v-else
                  class="sch-slot"
                  :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                  :title="slotTitle(s)"
                >
                  <span class="text-xs font-semibold">{{ s.time }}</span>
                  <span v-if="s.note" class="text-muted truncate max-w-full">{{ s.note }}</span>
                </span>
              </template>
              <button
                v-if="monthOverflow(d)"
                type="button"
                class="sch-more muted"
                @click="openDay(d)"
              >
                +{{ monthOverflow(d) }}
              </button>
            </div>
          </div>
        </div>

        <!-- неделя -->
        <div v-else class="overflow-x-auto mt-3">
          <div class="grid grid-cols-[repeat(7,minmax(150px,1fr))] min-w-[1050px] gap-2">
            <div
              v-for="(d, i) in weekDays"
              :key="d.toISOString()"
              class="sch-wday border border-line rounded-card p-2 min-h-[120px]"
              :class="{ 'is-today': isSameDay(d, today) }"
            >
              <div class="flex items-baseline justify-between pb-1-5 border-b border-b-line mb-1-5">
                <span class="text-xs font-semibold text-muted">{{ WEEKDAY_NAMES[i] }}</span>
                <span class="sch-day-num text-sm font-semibold self-end min-w-[1.4em] text-center rounded-pill px-1">{{ d.getDate() }}</span>
              </div>
              <div class="flex flex-col">
                <template v-for="s in slotsOn(d)" :key="s.id">
                  <button
                    v-if="canManage"
                    type="button"
                    class="sch-slot sch-slot-wide"
                    :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                    :title="slotTitle(s)"
                    @click="openEdit(s)"
                  >
                    <span class="text-xs font-semibold">{{ s.time }}</span>
                    <span v-if="repeatOf(s) !== 'weekly'" class="text-2xs muted">{{ repeatLabel(s) }}</span>
                    <span class="text-2xs muted">{{ s.durationMin }} мин</span>
                    <span v-if="s.note" class="text-muted truncate max-w-full">{{ s.note }}</span>
                    <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="text-2xs muted">
                      {{ s.groups.map(groupTitle).join(', ') }}
                    </span>
                  </button>
                  <div
                    v-else
                    :key="`${s.id}-v`"
                    class="sch-slot sch-slot-wide"
                    :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                    :title="slotTitle(s)"
                  >
                    <span class="text-xs font-semibold">{{ s.time }}</span>
                    <span v-if="repeatOf(s) !== 'weekly'" class="text-2xs muted">{{ repeatLabel(s) }}</span>
                    <span class="text-2xs muted">{{ s.durationMin }} мин</span>
                    <span v-if="s.note" class="text-muted truncate max-w-full">{{ s.note }}</span>
                    <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="text-2xs muted">
                      {{ s.groups.map(groupTitle).join(', ') }}
                    </span>
                  </div>
                </template>
                <span v-if="!slotsOn(d).length" class="muted py-3 text-center">—</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <BaseModal
        v-if="editorOpen"
        :title="editing ? 'Слот расписания' : 'Новый слот'"
        size="md"
        sheet
        @close="slotModal.close"
      >
        <div class="grid gap-3">
          <div class="row gap-3 items-stretch">
            <label class="flex-1 mb-0">
              Повторяемость
              <select v-model="form.repeat">
                <option v-for="r in REPEAT_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
              </select>
            </label>
            <label class="flex-1 mb-0">
              Длительность
              <span class="relative block">
                <input v-model.number="form.durationMin" type="number" min="5" max="600" step="5" class="w-full pr-7">
                <span class="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted pointer-events-none">мин</span>
              </span>
            </label>
          </div>
          <div class="row gap-3 items-stretch">
            <label v-if="form.repeat === 'weekly'" class="flex-1 mb-0">
              День недели
              <select v-model.number="form.weekday">
                <option v-for="(name, i) in WEEKDAY_NAMES" :key="name" :value="i + 1">{{ name }}</option>
              </select>
            </label>
            <label v-else-if="form.repeat === 'once'" class="flex-1 mb-0">
              Дата
              <input v-model="form.date" type="date">
            </label>
            <span v-else class="flex-1" />
            <label class="flex-1 mb-0">
              Время
              <input v-model="form.time" type="time">
            </label>
          </div>
          <GroupField v-model="form.groups" :slug="slug" />
          <div>
            <span class="muted text-sm">Цвет</span>
            <div class="row gap-2 flex-wrap mt-1">
              <button
                v-for="c in COLOR_OPTIONS"
                :key="c.value"
                type="button"
                class="sch-color-dot"
                :class="[`c-${c.value || 'none'}`, { 'is-active': form.color === c.value }]"
                :title="c.label"
                :aria-label="c.label"
                @click="form.color = c.value"
              />
            </div>
          </div>
          <label>
            Подпись (необязательно)
            <input v-model="form.note" placeholder="ОГЭ-тренажёр, консультация…" maxlength="200">
          </label>
          <p v-if="formError" class="error mt-2-5">{{ formError }}</p>
        </div>
        <template #foot>
          <button
            v-if="editing"
            class="danger-btn"
            :disabled="formBusy"
            @click="deleteSlot"
          >
            Удалить
          </button>
          <span class="flex-1" />
          <button @click="slotModal.close">Отмена</button>
          <button
            class="primary"
            :disabled="formBusy || !form.time || (form.repeat === 'once' && !form.date)"
            @click="saveSlot"
          >
            {{ formBusy ? '…' : 'Сохранить' }}
          </button>
        </template>
      </BaseModal>

      <BaseModal
        v-if="dayModalDate"
        :title="dayModalTitle"
        size="md"
        sheet
        @close="dayModal.close"
      >
        <div v-if="dayModalSlots.length" class="grid">
          <button
            v-for="s in dayModalSlots"
            :key="s.id"
            type="button"
            class="sch-slot sch-slot-wide"
            :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayModalDate ? dayToneClass(dayModalDate) : '', { 'is-static': !canManage }]"
            :title="slotTitle(s)"
            @click="canManage ? editFromDay(s) : null"
          >
            <span class="text-xs font-semibold">{{ s.time }}</span>
            <span v-if="repeatOf(s) !== 'weekly'" class="text-2xs muted">{{ repeatLabel(s) }}</span>
            <span class="text-2xs muted">{{ s.durationMin }} мин</span>
            <span v-if="s.note" class="text-muted truncate max-w-full">{{ s.note }}</span>
            <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="text-2xs muted">
              {{ s.groups.map(groupTitle).join(', ') }}
            </span>
          </button>
        </div>
        <p v-else class="muted">На этот день слотов нет.</p>
      </BaseModal>
    </div>
  </div>
</template>
