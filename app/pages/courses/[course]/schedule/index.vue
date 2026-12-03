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

// --- модалка дня: все слоты выбранной даты ---
const dayModalDate = ref<Date | null>(null)
const dayModalSlots = computed(() =>
  dayModalDate.value ? slotsOn(dayModalDate.value) : [],
)
const dayModalTitle = computed(() =>
  dayModalDate.value
    ? dayModalDate.value.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
    : '',
)
function openDay(d: Date) {
  dayModalDate.value = startOfDay(d)
}
function editFromDay(s: ScheduleSlot) {
  dayModalDate.value = null
  openEdit(s)
}

function slotTitle(s: ScheduleSlot): string {
  const parts = [repeatLabel(s), `${s.time}, ${s.durationMin} мин`]
  if (s.note) parts.push(s.note)
  if (!s.groups.includes(PUBLIC_GROUP) && s.groups.length) {
    parts.push(`группы: ${s.groups.map(groupTitle).join(', ')}`)
  }
  return parts.join(' · ')
}

// --- редактор слота ---
const editorOpen = ref(false)
const editing = ref<ScheduleSlot | null>(null)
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

function openCreate(weekday = weekdayOf(new Date())) {
  editing.value = null
  form.value = {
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
  editorOpen.value = true
}
function openEdit(s: ScheduleSlot) {
  editing.value = s
  form.value = {
    repeat: repeatOf(s),
    weekday: s.weekday ?? 1,
    date: s.date ?? isoDay(new Date()),
    time: s.time,
    durationMin: s.durationMin,
    groups: [...s.groups],
    color: s.color ?? '',
    note: s.note ?? '',
  }
  formError.value = ''
  editorOpen.value = true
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
    editorOpen.value = false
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
    editorOpen.value = false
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
        <SectionHead>
          Расписание
          <template #actions>
            <div class="row sch-toolbar">
              <div class="sch-view-toggle">
                <button
                  class="small"
                  :class="{ secondary: view !== 'month' }"
                  @click="view = 'month'"
                >
                  Месяц
                </button>
                <button
                  class="small"
                  :class="{ secondary: view !== 'week' }"
                  @click="view = 'week'"
                >
                  Неделя
                </button>
              </div>
              <select
                class="sch-group-filter"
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

        <div class="row sch-nav">
          <IconBtn icon="lucide:chevron-left" label="Назад" @click="shift(-1)" />
          <strong class="sch-period">{{ view === 'month' ? monthTitle : weekTitle }}</strong>
          <IconBtn icon="lucide:chevron-right" label="Вперёд" @click="shift(1)" />
          <button class="small secondary" @click="goToday">Сегодня</button>
        </div>

        <p v-if="!slots.length" class="muted" style="margin-top: var(--space-3);">
          Слотов пока нет{{ canManage ? ' — добавьте первый кнопкой «+»' : '' }}.
        </p>

        <!-- месяц -->
        <div v-if="view === 'month'" class="sch-month-wrap">
          <div class="sch-month">
            <div v-for="w in WEEKDAY_NAMES" :key="w" class="sch-month-dow">{{ w }}</div>
            <div
              v-for="d in monthCells"
              :key="d.toISOString()"
              class="sch-cell"
              :class="{ 'is-out': d.getMonth() !== cursor.getMonth(), 'is-today': isSameDay(d, today) }"
            >
              <span class="sch-day-num">{{ d.getDate() }}</span>
              <template v-for="s in monthSlots(d).slice(0, MONTH_VISIBLE)" :key="s.id">
                <button
                  v-if="canManage"
                  type="button"
                  class="sch-slot"
                  :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                  :title="slotTitle(s)"
                  @click="openEdit(s)"
                >
                  <span class="sch-slot-time">{{ s.time }}</span>
                  <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
                </button>
                <span
                  v-else
                  class="sch-slot"
                  :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                  :title="slotTitle(s)"
                >
                  <span class="sch-slot-time">{{ s.time }}</span>
                  <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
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
        <div v-else class="sch-week-wrap">
          <div class="sch-week">
            <div
              v-for="(d, i) in weekDays"
              :key="d.toISOString()"
              class="sch-wday"
              :class="{ 'is-today': isSameDay(d, today) }"
            >
              <div class="sch-wday-head">
                <span class="sch-wday-name">{{ WEEKDAY_NAMES[i] }}</span>
                <span class="sch-day-num">{{ d.getDate() }}</span>
              </div>
              <div class="sch-wday-slots">
                <template v-for="s in slotsOn(d)" :key="s.id">
                  <button
                    v-if="canManage"
                    type="button"
                    class="sch-slot sch-slot-wide"
                    :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayToneClass(d)]"
                    :title="slotTitle(s)"
                    @click="openEdit(s)"
                  >
                    <span class="sch-slot-time">{{ s.time }}</span>
                    <span v-if="repeatOf(s) !== 'weekly'" class="sch-slot-dur muted">{{ repeatLabel(s) }}</span>
                    <span class="sch-slot-dur muted">{{ s.durationMin }} мин</span>
                    <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
                    <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="sch-slot-groups muted">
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
                    <span class="sch-slot-time">{{ s.time }}</span>
                    <span v-if="repeatOf(s) !== 'weekly'" class="sch-slot-dur muted">{{ repeatLabel(s) }}</span>
                    <span class="sch-slot-dur muted">{{ s.durationMin }} мин</span>
                    <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
                    <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="sch-slot-groups muted">
                      {{ s.groups.map(groupTitle).join(', ') }}
                    </span>
                  </div>
                </template>
                <span v-if="!slotsOn(d).length" class="muted sch-empty-day">—</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <BaseModal
        v-if="editorOpen"
        :title="editing ? 'Слот расписания' : 'Новый слот'"
        width="min(520px, calc(100vw - 32px))"
        @close="editorOpen = false"
      >
        <div class="sch-form">
          <div class="row" style="gap: var(--space-3);">
            <label style="flex: 1;">
              Повторяемость
              <select v-model="form.repeat">
                <option v-for="r in REPEAT_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
              </select>
            </label>
            <label style="flex: 1;">
              Длительность
              <span class="sch-dur-field">
                <input v-model.number="form.durationMin" type="number" min="5" max="600" step="5">
                <span class="sch-dur-suffix">мин</span>
              </span>
            </label>
          </div>
          <div class="row" style="gap: var(--space-3);">
            <label v-if="form.repeat === 'weekly'" style="flex: 1;">
              День недели
              <select v-model.number="form.weekday">
                <option v-for="(name, i) in WEEKDAY_NAMES" :key="name" :value="i + 1">{{ name }}</option>
              </select>
            </label>
            <label v-else-if="form.repeat === 'once'" style="flex: 1;">
              Дата
              <input v-model="form.date" type="date">
            </label>
            <span v-else style="flex: 1;" />
            <label style="flex: 1;">
              Время
              <input v-model="form.time" type="time">
            </label>
          </div>
          <GroupField v-model="form.groups" :slug="slug" />
          <div>
            <span class="muted" style="font-size: var(--text-sm);">Цвет</span>
            <div class="row" style="gap: var(--space-2); flex-wrap: wrap; margin-top: var(--space-1);">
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
          <p v-if="formError" class="error" style="margin-top: var(--space-2-5);">{{ formError }}</p>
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
          <span class="grow" />
          <button @click="editorOpen = false">Отмена</button>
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
        width="min(480px, calc(100vw - 32px))"
        @close="dayModalDate = null"
      >
        <div v-if="dayModalSlots.length" class="sch-day-modal">
          <button
            v-for="s in dayModalSlots"
            :key="s.id"
            type="button"
            class="sch-slot sch-slot-wide"
            :class="[{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }, slotColorClass(s), dayModalDate ? dayToneClass(dayModalDate) : '', { 'is-static': !canManage }]"
            :title="slotTitle(s)"
            @click="canManage ? editFromDay(s) : null"
          >
            <span class="sch-slot-time">{{ s.time }}</span>
            <span v-if="repeatOf(s) !== 'weekly'" class="sch-slot-dur muted">{{ repeatLabel(s) }}</span>
            <span class="sch-slot-dur muted">{{ s.durationMin }} мин</span>
            <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
            <span v-if="!s.groups.includes(PUBLIC_GROUP)" class="sch-slot-groups muted">
              {{ s.groups.map(groupTitle).join(', ') }}
            </span>
          </button>
        </div>
        <p v-else class="muted">На этот день слотов нет.</p>
      </BaseModal>
    </div>
  </div>
</template>

<style scoped>
.sch-toolbar { gap: var(--space-2); flex-wrap: wrap; }
.sch-view-toggle { display: flex; gap: var(--space-1-5); }
.sch-view-toggle button {
  height: 40px;
  padding: 0 var(--space-4);
  font-size: var(--text-sm);
}
.sch-group-filter {
  height: 40px;
  font-size: var(--text-sm);
  max-width: 200px;
}

.sch-nav { margin-top: var(--space-3); }
.sch-period { font-size: var(--text-lg); }

.sch-month-wrap, .sch-week-wrap { overflow-x: auto; margin-top: var(--space-3); }

.sch-month {
  display: grid;
  grid-template-columns: repeat(7, minmax(110px, 1fr));
  min-width: 800px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  overflow: hidden;
}
.sch-month-dow {
  padding: var(--space-2) var(--space-2-5);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--muted);
  background: var(--bg-soft);
  border-bottom: 1px solid var(--line);
}
.sch-cell {
  min-height: 96px;
  padding: var(--space-1-5);
  border-right: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.sch-cell.is-out { background: transparent; }
.sch-cell.is-out .sch-day-num { color: var(--muted); opacity: .5; }
.sch-cell.is-today { background: color-mix(in srgb, #64748b 12%, var(--card)); }
.sch-day-num {
  font-size: var(--text-sm);
  font-weight: 600;
  align-self: flex-end;
  min-width: 1.4em;
  text-align: center;
  border-radius: var(--radius-pill);
  padding: 0 var(--space-1);
}
.is-today .sch-day-num {
  background: var(--accent);
  color: var(--accent-ink);
}

.sch-slot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  width: 100%;
  padding: var(--space-1) var(--space-1-5);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg-soft);
  font-size: var(--text-2xs);
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
}
.sch-slot:hover { border-color: var(--accent); }
.sch-slot.is-group { background: var(--accent-soft); border-color: var(--accent); }
.sch-slot.c-blue { background: color-mix(in srgb, #2b7aad 14%, var(--card)); border-color: #2b7aad; }
.sch-slot.c-green { background: color-mix(in srgb, #2e9e5b 14%, var(--card)); border-color: #2e9e5b; }
.sch-slot.c-amber { background: color-mix(in srgb, #d9a520 18%, var(--card)); border-color: #d9a520; }
.sch-slot.c-red { background: color-mix(in srgb, #ce3f3f 12%, var(--card)); border-color: #ce3f3f; }
.sch-slot.c-violet { background: color-mix(in srgb, #7c5cd6 13%, var(--card)); border-color: #7c5cd6; }
.sch-slot.c-gray { background: var(--bg-soft); border-color: var(--muted); }

/* возраст вхождения: прошлое — в градациях серого, сегодня — густая заливка */
.sch-slot.is-past { filter: grayscale(.9); opacity: .5; }
.sch-slot.is-past:hover { opacity: .75; }
.sch-slot.is-today.c-blue { background: color-mix(in srgb, #2b7aad 32%, var(--card)); }
.sch-slot.is-today.c-green { background: color-mix(in srgb, #2e9e5b 32%, var(--card)); }
.sch-slot.is-today.c-amber { background: color-mix(in srgb, #d9a520 34%, var(--card)); }
.sch-slot.is-today.c-red { background: color-mix(in srgb, #ce3f3f 28%, var(--card)); }
.sch-slot.is-today.c-violet { background: color-mix(in srgb, #7c5cd6 30%, var(--card)); }
.sch-slot.is-today.c-gray { background: color-mix(in srgb, var(--muted) 24%, var(--card)); }
.sch-slot.is-today.c-none { background: var(--accent-soft); border-color: var(--accent); }

.sch-color-dot {
  width: 26px;
  height: 26px;
  padding: 0;
  border-radius: var(--radius-pill);
  border: 2px solid var(--line);
  cursor: pointer;
}
.sch-color-dot.is-active { border-color: var(--ink); }
.sch-color-dot.c-none { background: var(--card); }
.sch-color-dot.c-blue { background: #2b7aad; }
.sch-color-dot.c-green { background: #2e9e5b; }
.sch-color-dot.c-amber { background: #d9a520; }
.sch-color-dot.c-red { background: #ce3f3f; }
.sch-color-dot.c-violet { background: #7c5cd6; }
.sch-color-dot.c-gray { background: var(--muted); }
.sch-slot-time { font-weight: 600; font-size: var(--text-xs); }
.sch-slot-note {
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.sch-slot-dur { font-size: var(--text-2xs); }
.sch-slot-groups { font-size: var(--text-2xs); }
.sch-slot-wide { padding: var(--space-1-5); margin-bottom: var(--space-1-5); }
.sch-more {
  font-size: var(--text-2xs);
  padding: var(--space-px) var(--space-1-5);
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  cursor: pointer;
  text-align: left;
  align-self: flex-start;
}
.sch-more:hover {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--ink);
}
.sch-day-modal { display: grid; }
.sch-slot.is-static { cursor: default; }
.sch-slot.is-static:hover { border-color: var(--line); }
.sch-empty-day { padding: var(--space-3) 0; text-align: center; }

.sch-week {
  display: grid;
  grid-template-columns: repeat(7, minmax(150px, 1fr));
  min-width: 1050px;
  gap: var(--space-2);
}
.sch-wday {
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  padding: var(--space-2);
  min-height: 120px;
}
.sch-wday.is-today {
  background: color-mix(in srgb, #64748b 8%, var(--card));
  border-color: color-mix(in srgb, #64748b 40%, var(--line));
}
.sch-wday-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: var(--space-1-5);
  border-bottom: 1px solid var(--line);
  margin-bottom: var(--space-1-5);
}
.sch-wday-name { font-size: var(--text-xs); font-weight: 600; color: var(--muted); }
.sch-wday-slots { display: flex; flex-direction: column; }

.sch-form { display: grid; gap: var(--space-3); }
.sch-form label { display: grid; gap: var(--space-1); margin-bottom: 0; }
.sch-form .row { align-items: stretch; }
.sch-dur-field { position: relative; display: block; }
.sch-dur-field input { width: 100%; padding-right: var(--space-7); }
.sch-dur-suffix {
  position: absolute;
  right: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  font-size: var(--text-sm);
  color: var(--muted);
  pointer-events: none;
}
.grow { flex: 1; }
</style>
