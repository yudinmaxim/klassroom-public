<script setup lang="ts">
import type { AttendanceEntry, AttendanceStatus } from '#shared/types'
import type { TableColumn } from '~/utils/table'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const canManage = computed(() => coursePageData.value?.canManageAttendance ?? false)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Посещаемость' }]
    : [{ label: 'Курсы', to: '/' }]
})

interface RosterEntry { username: string, pseudonym: string }
const { data, refresh } = await useFetch<{ entries: AttendanceEntry[], roster: RosterEntry[] }>(
  `/api/courses/${course.value?.slug}/attendance`,
)
const entries = computed(() => data.value?.entries ?? [])
const roster = computed(() => data.value?.roster ?? [])

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: 'Был',
  late: 'Опоздал',
  absent: 'Не был',
  excused: 'Уваж. причина',
}
const STATUS_ORDER: AttendanceStatus[] = ['present', 'late', 'absent', 'excused']

function statusLabel(s?: AttendanceStatus): string {
  return s ? STATUS_LABEL[s] : '—'
}

/** «Был(а)» = present + late; excused и absent — не считаются. */
function attendedCount(e: AttendanceEntry): number {
  return Object.values(e.marks).filter(m => m.status === 'present' || m.status === 'late').length
}

/** Дни занятий по возрастанию даты — колонки матрицы. */
const days = computed(() => [...entries.value].sort((a, b) => a.date.localeCompare(b.date)))

function dayTitle(date: string): string {
  return formatDate(date, 'D MMM, dd')
}

/** «1 занятие», «2 занятия», «5 занятий» — подзаголовок журнала. */
function lessonsLabel(n: number): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return `${n} занятие`
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} занятия`
  return `${n} занятий`
}

/** День по ключу колонки `day-<id>` — для слотов DataTable. */
const dayByKey = computed(() => new Map(days.value.map(d => [`day-${d.id}`, d])))
function markOf(key: string, username: string) {
  return dayByKey.value.get(key)?.marks[username]
}

const columns = computed<TableColumn[]>(() => [
  { key: 'student', label: 'Ученик', primary: true, class: 'att-sticky' },
  ...days.value.map(d => ({ key: `day-${d.id}`, label: dayTitle(d.date), class: 'min-w-[120px]', stack: true })),
])

// --- создание/редактирование записи (?entry=<id|new>) ---
const entryModal = useRouteModal('entry')
const formOpen = computed(() => entryModal.routeValue.value !== null)
const formEntry = computed<AttendanceEntry | null>(() => {
  const v = entryModal.routeValue.value
  if (!v || v === 'new') return null
  return entries.value.find(e => e.id === v) ?? null
})
const form = ref({ date: '', title: '', comment: '' })
const formBusy = ref(false)
const formError = ref('')

watch(formOpen, (v) => {
  if (!v) return
  const e = formEntry.value
  form.value = e
    ? { date: e.date, title: e.title ?? '', comment: e.comment ?? '' }
    : { date: new Date().toISOString().slice(0, 10), title: '', comment: '' }
  formError.value = ''
})

function openCreate() {
  void entryModal.open('new')
}

function openEdit(e: AttendanceEntry) {
  void entryModal.open(e.id)
}

async function saveEntry() {
  if (formBusy.value || !form.value.date) return
  formBusy.value = true
  formError.value = ''
  const body = {
    date: form.value.date,
    title: form.value.title.trim() || undefined,
    comment: form.value.comment.trim() || undefined,
  }
  try {
    if (formEntry.value) {
      await $fetch(`/api/courses/${course.value?.slug}/attendance/${formEntry.value.id}`, {
        method: 'PATCH',
        body: { ...body, title: body.title ?? null, comment: body.comment ?? null },
      })
    } else {
      await $fetch(`/api/courses/${course.value?.slug}/attendance`, { method: 'POST', body })
    }
    void entryModal.close()
    await refresh()
  } catch (e2) {
    formError.value = errText(e2, 'Не удалось сохранить запись')
  } finally {
    formBusy.value = false
  }
}

// --- отметки ---
const markBusy = ref('') // `${entryId}:${username}` — блокируем повторные клики

async function saveMarks(entry: AttendanceEntry, marks: AttendanceEntry['marks']) {
  const key = `${entry.id}:*`
  if (markBusy.value) return
  markBusy.value = key
  try {
    await $fetch(`/api/courses/${course.value?.slug}/attendance/${entry.id}`, {
      method: 'PATCH',
      body: { marks },
    })
    await refresh()
  } catch (e) {
    formError.value = errText(e, 'Не удалось сохранить отметку')
  } finally {
    markBusy.value = ''
  }
}

/**
 * Отметки только по текущему ростеру: если ученик удалён из курса, его старая
 * отметка осталась бы в записи, и сервер отклонял бы КАЖДЫЙ PATCH (400),
 * из-за чего селекты визуально «отскакивали».
 */
function pruneMarks(marks: AttendanceEntry['marks']): AttendanceEntry['marks'] {
  const known = new Set(roster.value.map(s => s.username))
  return Object.fromEntries(
    Object.entries(marks).filter(([u]) => known.has(u)),
  ) as AttendanceEntry['marks']
}

function setStatus(entry: AttendanceEntry, username: string, status: string) {
  const cur = entry.marks[username]
  const marks = pruneMarks(Object.fromEntries(
    Object.entries(entry.marks).filter(([u]) => u !== username),
  ) as AttendanceEntry['marks'])
  if (status) {
    marks[username] = { status: status as AttendanceStatus, ...(cur?.note ? { note: cur.note } : {}) }
  }
  void saveMarks(entry, marks)
}

// Выбор отметки на мобильном — в модалке-шите со списком (дропдаун в карточке
// мог упираться в край экрана).
interface MarkTarget { entry: AttendanceEntry, username: string, pseudonym: string }
const markTarget = ref<MarkTarget | null>(null)
function openMark(entry: AttendanceEntry, username: string, pseudonym: string) {
  markTarget.value = { entry, username, pseudonym }
}
function chooseMark(status: string) {
  const t = markTarget.value
  markTarget.value = null
  if (t) setStatus(t.entry, t.username, status)
}

function setNote(entry: AttendanceEntry, username: string, note: string) {
  const marks = pruneMarks({ ...entry.marks })
  const cur = marks[username]
  if (!cur) return // заметка без отметки не имеет смысла
  const trimmed = note.trim()
  if (trimmed) marks[username] = { ...cur, note: trimmed }
  else {
    const { note: _note, ...rest } = cur
    marks[username] = rest
  }
  void saveMarks(entry, marks)
}

// --- удаление ---
const deleteTarget = ref<AttendanceEntry | null>(null)
const deleteBusy = ref(false)

async function confirmDelete() {
  const e = deleteTarget.value
  deleteTarget.value = null
  if (!e || deleteBusy.value) return
  deleteBusy.value = true
  try {
    await $fetch(`/api/courses/${course.value?.slug}/attendance/${e.id}`, { method: 'DELETE' })
    await refresh()
  } catch (e2) {
    formError.value = errText(e2, 'Не удалось удалить запись')
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <div class="course-page">
    <div class="course-content">
      <div class="card">
        <SectionHead>
          Журнал посещаемости
          <template #sub>{{ lessonsLabel(days.length) }}</template>
          <template v-if="canManage" #actions>
            <IconBtn icon="lucide:plus" label="Новая запись" @click="openCreate" />
          </template>
        </SectionHead>

        <p v-if="formError" class="error mb-3">{{ formError }}</p>

        <p v-if="!days.length" class="muted">
          Занятий пока нет — добавленные дни появятся колонками таблицы.
        </p>

        <div class="mt-3">
          <DataTable
            :rows="roster"
            :columns="columns"
            row-key="username"
            responsive
            table-class="att-matrix min-w-full"
            empty-text="В курсе пока нет учеников."
          >
            <template #head="{ column, mobile }">
              <template v-if="dayByKey.has(column.key)">
                <template v-if="mobile">
                  <span class="font-semibold whitespace-nowrap">{{ dayTitle(dayByKey.get(column.key)!.date) }}</span>
                  <span class="muted"> · {{ attendedCount(dayByKey.get(column.key)!) }}/{{ roster.length }}</span>
                </template>
                <div v-else class="flex flex-col items-center gap-0-5">
                  <span class="font-semibold whitespace-nowrap">{{ dayTitle(dayByKey.get(column.key)!.date) }}</span>
                  <span v-if="dayByKey.get(column.key)!.title" class="text-2xs font-normal text-muted max-w-[140px] truncate">{{ dayByKey.get(column.key)!.title }}</span>
                  <span v-if="canManage" class="flex gap-0-5">
                    <IconBtn icon="lucide:pencil" label="Изменить занятие" @click="openEdit(dayByKey.get(column.key)!)" />
                    <IconBtn icon="lucide:trash-2" label="Удалить занятие" danger @click="deleteTarget = dayByKey.get(column.key)!" />
                  </span>
                </div>
              </template>
              <template v-else>{{ column.label }}<template v-if="mobile">:</template></template>
            </template>

            <template #cell="{ row, column, mobile }">
              <template v-if="dayByKey.has(column.key)">
                <!-- на мобильном нативный пикер уезжает в низ экрана — выбор в модалке -->
                <button
                  v-if="canManage && mobile"
                  type="button"
                  class="small w-full flex items-center justify-between gap-1"
                  aria-label="Отметка посещаемости"
                  :disabled="markBusy !== ''"
                  @click="openMark(dayByKey.get(column.key)!, row.username, row.pseudonym)"
                >
                  <span
                    class="att-status"
                    :class="`st-${markOf(column.key, row.username)?.status ?? 'none'}`"
                  >{{ markOf(column.key, row.username)?.status ? statusLabel(markOf(column.key, row.username)?.status) : 'Посещаемость' }}</span>
                  <Icon name="lucide:chevron-down" class="w-3-5 h-3-5 text-muted" />
                </button>
                <select
                  v-else-if="canManage"
                  class="w-full text-sm"
                  :class="`st-${markOf(column.key, row.username)?.status ?? 'none'}`"
                  :value="markOf(column.key, row.username)?.status ?? ''"
                  :disabled="markBusy !== ''"
                  @change="setStatus(dayByKey.get(column.key)!, row.username, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="">Посещаемость</option>
                  <option v-for="st in STATUS_ORDER" :key="st" :value="st">{{ STATUS_LABEL[st] }}</option>
                </select>
                <span v-else class="att-status" :class="`st-${markOf(column.key, row.username)?.status ?? 'none'}`">
                  {{ statusLabel(markOf(column.key, row.username)?.status) }}
                </span>
                <input
                  v-if="canManage && markOf(column.key, row.username)"
                  class="w-full mt-1 text-2xs px-1-5 py-1"
                  :value="markOf(column.key, row.username)?.note ?? ''"
                  :disabled="markBusy !== ''"
                  placeholder="заметка"
                  @change="setNote(dayByKey.get(column.key)!, row.username, ($event.target as HTMLInputElement).value)"
                >
                <span
                  v-else-if="markOf(column.key, row.username)?.note"
                  class="block mt-1 text-2xs text-muted max-w-[140px] truncate"
                  :title="markOf(column.key, row.username)?.note"
                >{{ markOf(column.key, row.username)?.note }}</span>
              </template>
              <template v-else>
                {{ row.pseudonym }} <span class="muted">({{ row.username }})</span>
              </template>
            </template>

            <template #foot="{ columns: cols }">
              <td v-for="(c, ci) in (days.length ? cols : [])" :key="c.key" :class="[c.class, 'muted']">
                <template v-if="ci === 0">Был(а)</template>
                <template v-else-if="dayByKey.has(c.key)">{{ attendedCount(dayByKey.get(c.key)!) }}/{{ roster.length }}</template>
              </td>
            </template>
          </DataTable>
        </div>

        <p v-if="days.length" class="muted mt-3 text-sm">
          Отметки: <span class="att-status st-present">Был</span> ·
          <span class="att-status st-late">Опоздал</span> ·
          <span class="att-status st-absent">Не был</span> ·
          <span class="att-status st-excused">Уваж. причина</span>
        </p>
      </div>

      <BaseModal
        v-if="formOpen"
        :title="formEntry ? 'Запись журнала' : 'Новая запись'"
        size="md"
        sheet
        @close="entryModal.close"
      >
        <label>
          Дата занятия
          <input v-model="form.date" type="date">
        </label>
        <label class="mt-3">
          Подпись (необязательно)
          <input v-model="form.title" placeholder="пара 2, контрольная…" maxlength="200">
        </label>
        <label class="mt-3">
          Комментарий (необязательно)
          <textarea v-model="form.comment" rows="2" maxlength="2000" />
        </label>
        <p v-if="formError" class="error mt-2-5">{{ formError }}</p>
        <template #foot>
          <button @click="entryModal.close">Отмена</button>
          <button class="primary" :disabled="formBusy || !form.date" @click="saveEntry">
            {{ formBusy ? '…' : 'Сохранить' }}
          </button>
        </template>
      </BaseModal>

      <ConfirmModal
        v-if="deleteTarget"
        title="Удалить запись?"
        :message="`Запись от ${formatDate(deleteTarget.date, 'dddd, D MMMM YYYY')} будет удалена вместе со всеми отметками.`"
        confirm-label="Удалить"
        danger
        @confirm="confirmDelete"
        @cancel="deleteTarget = null"
      />

      <BaseModal
        v-if="markTarget"
        title="Отметка посещаемости"
        size="sm"
        sheet
        @close="markTarget = null"
      >
        <p class="muted mb-2-5">
          {{ markTarget.pseudonym }} · {{ dayTitle(markTarget.entry.date) }}
        </p>
        <div class="flex flex-col gap-1-5">
          <button
            v-for="st in STATUS_ORDER"
            :key="st"
            :class="{ primary: markTarget.entry.marks[markTarget.username]?.status === st }"
            @click="chooseMark(st)"
          >{{ STATUS_LABEL[st] }}</button>
          <button
            v-if="markTarget.entry.marks[markTarget.username]"
            @click="chooseMark('')"
          >Сбросить отметку</button>
        </div>
      </BaseModal>
    </div>
  </div>
</template>
