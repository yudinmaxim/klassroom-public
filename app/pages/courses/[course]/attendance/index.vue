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
  const marks = Object.fromEntries(
    Object.entries(entry.marks)
      .filter(([u]) => u !== username || status !== '')
      .map(([u, m]) => [u, u === username && status
        ? { status: status as AttendanceStatus, note: m.note }
        : m]),
  ) as AttendanceEntry['marks']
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
          Журнал посещаемости ({{ entries.length }})
          <template v-if="canManage" #actions>
            <IconBtn icon="lucide:plus" label="Новая запись" @click="openCreate" />
          </template>
        </SectionHead>

        <p v-if="formError" class="error" style="margin-bottom: var(--space-3);">{{ formError }}</p>

        <p v-if="!entries.length" class="muted">
          Записей пока нет.{{ canManage ? ' Нажмите «+», чтобы добавить занятие.' : '' }}
        </p>

        <div v-for="e in entries" :key="e.id" class="att-entry">
          <div class="att-entry-head">
            <div>
              <strong>{{ formatDate(e.date) }}</strong>
              <span v-if="e.title" class="att-title"> · {{ e.title }}</span>
            </div>
            <div class="row" style="gap: var(--space-2); align-items: center;">
              <span class="muted att-stats">
                был(а): {{ attendedCount(e) }} из {{ roster.length }}
              </span>
              <template v-if="canManage">
                <IconBtn icon="lucide:pencil" label="Редактировать" @click="openEdit(e)" />
                <IconBtn icon="lucide:trash-2" label="Удалить" danger @click="deleteTarget = e" />
              </template>
            </div>
          </div>
          <p v-if="e.comment" class="muted att-comment">{{ e.comment }}</p>

          <table v-if="roster.length" class="data-table att-table">
            <thead>
              <tr>
                <th>Ученик</th>
                <th>Отметка</th>
                <th v-if="canManage">Заметка</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in roster" :key="s.username">
                <td>{{ s.pseudonym }} <span class="muted">({{ s.username }})</span></td>
                <td>
                  <select
                    v-if="canManage"
                    :value="e.marks[s.username]?.status ?? ''"
                    :disabled="markBusy !== ''"
                    @change="setStatus(e, s.username, ($event.target as HTMLSelectElement).value)"
                  >
                    <option value="">—</option>
                    <option v-for="st in STATUS_ORDER" :key="st" :value="st">{{ STATUS_LABEL[st] }}</option>
                  </select>
                  <span
                    v-else
                    class="att-status"
                    :class="`st-${e.marks[s.username]?.status ?? 'none'}`"
                  >
                    {{ statusLabel(e.marks[s.username]?.status) }}
                    <span v-if="e.marks[s.username]?.note" class="muted"> — {{ e.marks[s.username]?.note }}</span>
                  </span>
                </td>
                <td v-if="canManage">
                  <input
                    :value="e.marks[s.username]?.note ?? ''"
                    :disabled="!e.marks[s.username] || markBusy !== ''"
                    placeholder="необязательно"
                    @change="setNote(e, s.username, ($event.target as HTMLInputElement).value)"
                  >
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="muted">В курсе пока нет учеников.</p>
        </div>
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
.att-entry {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
  margin-top: var(--space-4);
}
.att-entry:first-of-type {
  border-top: none;
  padding-top: 0;
  margin-top: var(--space-3);
}
.att-entry-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.att-title { color: var(--muted); font-weight: normal; }
.att-stats { font-size: var(--text-xs); white-space: nowrap; }
.att-comment { margin: var(--space-1-5) 0 0; font-size: var(--text-sm); }
.att-table { margin-top: var(--space-3); }
.att-table select { width: 150px; }
.att-table input { width: 100%; max-width: 220px; }
.att-status { font-weight: 600; }
.att-status.st-present { color: var(--ok); }
.att-status.st-late { color: var(--warn-ink); }
.att-status.st-absent { color: var(--danger); }
.att-status.st-excused { color: var(--muted); }
.att-status.st-none { color: var(--muted); font-weight: normal; }
</style>
