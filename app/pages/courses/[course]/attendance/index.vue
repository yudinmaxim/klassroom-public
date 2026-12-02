<script setup lang="ts">
import type { AttendanceEntry, AttendanceStatus } from '#shared/types'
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

function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'long', year: 'numeric', weekday: 'long',
  })
}

/** Дни занятий по возрастанию даты — колонки матрицы. */
const days = computed(() => [...entries.value].sort((a, b) => a.date.localeCompare(b.date)))

function dayTitle(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'short', weekday: 'short',
  })
}

// --- создание/редактирование записи ---
const formOpen = ref(false)
const formEntry = ref<AttendanceEntry | null>(null) // null = создание
const form = ref({ date: '', title: '', comment: '' })
const formBusy = ref(false)
const formError = ref('')

function openCreate() {
  formEntry.value = null
  form.value = { date: new Date().toISOString().slice(0, 10), title: '', comment: '' }
  formError.value = ''
  formOpen.value = true
}

function openEdit(e: AttendanceEntry) {
  formEntry.value = e
  form.value = { date: e.date, title: e.title ?? '', comment: e.comment ?? '' }
  formError.value = ''
  formOpen.value = true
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
    formOpen.value = false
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

function setStatus(entry: AttendanceEntry, username: string, status: string) {
  const cur = entry.marks[username]
  const marks = Object.fromEntries(
    Object.entries(entry.marks).filter(([u]) => u !== username),
  ) as AttendanceEntry['marks']
  if (status) {
    marks[username] = { status: status as AttendanceStatus, ...(cur?.note ? { note: cur.note } : {}) }
  }
  void saveMarks(entry, marks)
}

function setNote(entry: AttendanceEntry, username: string, note: string) {
  const marks = { ...entry.marks }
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
          Журнал посещаемости ({{ days.length }}{{ days.length === 1 ? ' занятие' : ' занятий' }})
          <template v-if="canManage" #actions>
            <IconBtn icon="lucide:plus" label="Новая запись" @click="openCreate" />
          </template>
        </SectionHead>

        <p v-if="formError" class="error" style="margin-bottom: var(--space-3);">{{ formError }}</p>

        <p v-if="!days.length" class="muted">
          Занятий пока нет — добавленные дни появятся колонками таблицы.
        </p>

        <div v-if="!roster.length" class="muted">
          В курсе пока нет учеников.
        </div>

        <div v-else class="att-matrix-wrap">
          <table class="data-table att-matrix">
            <thead>
              <tr>
                <th class="att-sticky">Ученик</th>
                <th v-if="!days.length" class="att-day">
                  <span class="att-day-date muted">День занятия</span>
                </th>
                <th v-for="d in days" :key="d.id" class="att-day">
                  <div class="att-day-head">
                    <span class="att-day-date">{{ dayTitle(d.date) }}</span>
                    <span v-if="d.title" class="att-day-title">{{ d.title }}</span>
                    <span v-if="canManage" class="att-day-actions">
                      <IconBtn icon="lucide:pencil" label="Изменить занятие" @click="openEdit(d)" />
                      <IconBtn icon="lucide:trash-2" label="Удалить занятие" danger @click="deleteTarget = d" />
                    </span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in roster" :key="s.username">
                <td class="att-sticky att-student">
                  {{ s.pseudonym }} <span class="muted">({{ s.username }})</span>
                </td>
                <td v-if="!days.length" class="att-cell muted">—</td>
                <td v-for="d in days" :key="d.id" class="att-cell">
                  <select
                    v-if="canManage"
                    class="att-status-select"
                    :class="`st-${d.marks[s.username]?.status ?? 'none'}`"
                    :value="d.marks[s.username]?.status ?? ''"
                    :disabled="markBusy !== ''"
                    @change="setStatus(d, s.username, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">—</option>
                    <option v-for="st in STATUS_ORDER" :key="st" :value="st">{{ STATUS_LABEL[st] }}</option>
                  </select>
                  <span
                    v-else
                    class="att-status"
                    :class="`st-${d.marks[s.username]?.status ?? 'none'}`"
                  >
                    {{ statusLabel(d.marks[s.username]?.status) }}
                  </span>
                  <input
                    v-if="canManage && d.marks[s.username]"
                    class="att-note"
                    :value="d.marks[s.username]?.note ?? ''"
                    :disabled="markBusy !== ''"
                    placeholder="заметка"
                    @change="setNote(d, s.username, ($event.target as HTMLInputElement).value)"
                  >
                  <span
                    v-else-if="d.marks[s.username]?.note"
                    class="att-note-view"
                    :title="d.marks[s.username]?.note"
                  >{{ d.marks[s.username]?.note }}</span>
                </td>
              </tr>
            </tbody>
            <tfoot v-if="days.length">
              <tr>
                <td class="att-sticky att-student muted">Был(а)</td>
                <td v-for="d in days" :key="d.id" class="att-cell muted">
                  {{ attendedCount(d) }}/{{ roster.length }}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <p v-if="days.length" class="muted att-legend">
          Отметки: <span class="att-status st-present">Был</span> ·
          <span class="att-status st-late">Опоздал</span> ·
          <span class="att-status st-absent">Не был</span> ·
          <span class="att-status st-excused">Уваж. причина</span>
        </p>
      </div>

      <BaseModal
        v-if="formOpen"
        :title="formEntry ? 'Запись журнала' : 'Новая запись'"
        width="min(480px, calc(100vw - 32px))"
        @close="formOpen = false"
      >
        <label>
          Дата занятия
          <input v-model="form.date" type="date">
        </label>
        <label style="margin-top: var(--space-3);">
          Подпись (необязательно)
          <input v-model="form.title" placeholder="пара 2, контрольная…" maxlength="200">
        </label>
        <label style="margin-top: var(--space-3);">
          Комментарий (необязательно)
          <textarea v-model="form.comment" rows="2" maxlength="2000" />
        </label>
        <p v-if="formError" class="error" style="margin-top: var(--space-2-5);">{{ formError }}</p>
        <template #foot>
          <button @click="formOpen = false">Отмена</button>
          <button class="primary" :disabled="formBusy || !form.date" @click="saveEntry">
            {{ formBusy ? '…' : 'Сохранить' }}
          </button>
        </template>
      </BaseModal>

      <ConfirmModal
        v-if="deleteTarget"
        title="Удалить запись?"
        :message="`Запись от ${formatDate(deleteTarget.date)} будет удалена вместе со всеми отметками.`"
        confirm-label="Удалить"
        danger
        @confirm="confirmDelete"
        @cancel="deleteTarget = null"
      />
    </div>
  </div>
</template>

<style scoped>
.att-matrix-wrap { overflow-x: auto; margin-top: var(--space-3); }
.att-matrix { min-width: 100%; }
.att-matrix th, .att-matrix td {
  vertical-align: top;
  padding: var(--space-1-5) var(--space-2);
}
.att-day { min-width: 120px; }
.att-day-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-0-5);
}
.att-day-date { font-weight: 600; white-space: nowrap; }
.att-day-title {
  font-size: var(--text-2xs);
  font-weight: normal;
  color: var(--muted);
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.att-day-actions {
  display: flex;
  gap: var(--space-0-5);
  opacity: 0;
  transition: opacity 150ms ease;
}
.att-day:hover .att-day-actions { opacity: 1; }
.att-sticky {
  position: sticky;
  left: 0;
  z-index: 2;
  background: var(--card);
  min-width: 160px;
  max-width: 200px;
}
.att-student { font-weight: 500; }
.att-cell { min-width: 120px; }
.att-status-select { width: 100%; font-size: var(--text-sm); }
.att-note {
  width: 100%;
  margin-top: var(--space-1);
  font-size: var(--text-2xs);
  padding: var(--space-1) var(--space-1-5);
}
.att-note-view {
  display: block;
  margin-top: var(--space-1);
  font-size: var(--text-2xs);
  color: var(--muted);
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.att-status { font-weight: 600; font-size: var(--text-sm); }
.att-status.st-present { color: var(--ok); }
.att-status.st-late { color: var(--warn-ink); }
.att-status.st-absent { color: var(--danger); }
.att-status.st-excused { color: var(--muted); }
.att-status.st-none { color: var(--muted); font-weight: normal; }
.att-legend { margin-top: var(--space-3); font-size: var(--text-sm); }
</style>
