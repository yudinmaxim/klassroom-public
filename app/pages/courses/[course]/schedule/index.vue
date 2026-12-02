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
  { value: 'monthly', label: 'Раз в месяц' },
]
const REPEAT_LABEL: Record<ScheduleRepeat, string> = {
  once: 'разово',
  daily: 'ежедневно',
  weekly: 'еженедельно',
  monthly: 'ежемесячно',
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
    case 'monthly': return s.dayOfMonth === d.getDate()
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
  dayOfMonth: 1,
  date: '',
  time: '18:00',
  durationMin: 60,
  groups: [PUBLIC_GROUP] as string[],
  note: '',
})
const formError = ref('')
const formBusy = ref(false)

function openCreate(weekday = weekdayOf(new Date())) {
  editing.value = null
  form.value = {
    repeat: 'weekly',
    weekday,
    dayOfMonth: new Date().getDate(),
    date: isoDay(new Date()),
    time: '18:00',
    durationMin: 60,
    groups: [PUBLIC_GROUP],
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
    dayOfMonth: s.dayOfMonth ?? 1,
    date: s.date ?? isoDay(new Date()),
    time: s.time,
    durationMin: s.durationMin,
    groups: [...s.groups],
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
        dayOfMonth: s.dayOfMonth,
        date: s.date,
        time: s.time,
        durationMin: s.durationMin,
        groups: s.groups,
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
    ...(form.value.repeat === 'monthly' ? { dayOfMonth: form.value.dayOfMonth } : {}),
    ...(form.value.repeat === 'once' ? { date: form.value.date } : {}),
    time: form.value.time,
    durationMin: form.value.durationMin,
    groups: form.value.groups.length ? [...form.value.groups] : [],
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
              <div class="row" style="gap: var(--space-1-5); flex-wrap: wrap;">
                <button
                  class="small secondary"
                  :class="{ 'is-active': filterGroup === 'all' }"
                  @click="filterGroup = 'all'"
                >
                  Все
                </button>
                <button
                  v-for="g in groups ?? []"
                  :key="g.id"
                  class="small secondary"
                  :class="{ 'is-active': filterGroup === g.id }"
                  @click="filterGroup = filterGroup === g.id ? 'all' : g.id"
                >
                  {{ g.title }}
                </button>
              </div>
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
                  :class="{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }"
                  :title="slotTitle(s)"
                  @click="openEdit(s)"
                >
                  <span class="sch-slot-time">{{ s.time }}</span>
                  <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
                </button>
                <span
                  v-else
                  class="sch-slot"
                  :class="{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }"
                  :title="slotTitle(s)"
                >
                  <span class="sch-slot-time">{{ s.time }}</span>
                  <span v-if="s.note" class="sch-slot-note">{{ s.note }}</span>
                </span>
              </template>
              <span v-if="monthOverflow(d)" class="sch-more muted">+{{ monthOverflow(d) }}</span>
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
                    :class="{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }"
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
                    :class="{ 'is-group': !s.groups.includes(PUBLIC_GROUP) }"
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
          <div class="row" style="gap: var(--space-3); align-items: flex-end;">
            <label style="flex: 1;">
              Повторяемость
              <select v-model="form.repeat">
                <option v-for="r in REPEAT_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
              </select>
            </label>
            <label style="flex: 1;">
              Длительность, мин
              <input v-model.number="form.durationMin" type="number" min="5" max="600" step="5">
            </label>
          </div>
          <div class="row" style="gap: var(--space-3); align-items: flex-end;">
            <label v-if="form.repeat === 'weekly'" style="flex: 1;">
              День недели
              <select v-model.number="form.weekday">
                <option v-for="(name, i) in WEEKDAY_NAMES" :key="name" :value="i + 1">{{ name }}</option>
              </select>
            </label>
            <label v-else-if="form.repeat === 'monthly'" style="flex: 1;">
              Число месяца
              <input v-model.number="form.dayOfMonth" type="number" min="1" max="31">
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
          <label style="margin-top: var(--space-3);">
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
    </div>
  </div>
</template>

<style scoped>
.sch-toolbar { gap: var(--space-2); flex-wrap: wrap; }
.sch-view-toggle { display: flex; gap: var(--space-1); }
.sch-view-toggle button + button { border-left: none; border-radius: 0 var(--radius-control) var(--radius-control) 0; }
.sch-view-toggle button:first-child { border-radius: var(--radius-control) 0 0 var(--radius-control); }
.sch-view-toggle button.is-active,
button.small.secondary.is-active {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent);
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
.sch-cell.is-out { background: var(--bg-soft); }
.sch-cell.is-out .sch-day-num { color: var(--muted); opacity: .5; }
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
.sch-more { font-size: var(--text-2xs); padding-left: var(--space-1); }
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
.sch-wday.is-today { border-color: var(--accent); }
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

.sch-form label { display: block; margin-bottom: var(--space-3); }
.grow { flex: 1; }
</style>
