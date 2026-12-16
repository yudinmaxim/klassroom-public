<script setup lang="ts">
import { errText } from '#shared/errors'
import type { TableColumn } from '~/utils/table'
import { useCourseContext } from '~/composables/useCourseContext'
import { onNotification } from '~/composables/useNotifications'
import { chatHasUnread } from '~/composables/useSubmissionChat'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const canAssignments = computed(() => coursePageData.value?.canAssignments ?? false)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Задания' }]
    : [{ label: 'Курсы', to: '/' }]
})

interface AssignmentRow {
  id: string
  slug: string
  title: string
  type: 'general' | 'private'
  status: 'draft' | 'published'
  due: string | null
  submissionCount: number
  myStatus?: 'none' | 'submitted' | 'returned'
  myGrade?: number | null
  myLastCommentAt?: string | null
  updatedAt: string
  groups?: string[]
  audience?: string[]
  audienceNames?: string[]
}
const assignments = ref<AssignmentRow[]>([])
const assignmentsError = ref('')

async function loadAssignments() {
  assignmentsError.value = ''
  try {
    const res = await $fetch<{ assignments: AssignmentRow[] }>(
      `/api/courses/${course.value?.slug}/assignments`,
    )
    assignments.value = res.assignments
  } catch (e) {
    assignmentsError.value = errText(e, 'Не удалось загрузить задания')
  }
}
onMounted(() => { if (course.value) void loadAssignments() })

// live-обновление: выдача/отзыв/сдача меняют список и счётчики
onMounted(() => onNotification((n) => {
  if (n.course !== course.value?.slug) return
  if (n.type.startsWith('assignment.') || n.type.startsWith('submission.') || n.type === 'comment.created') {
    void loadAssignments()
  }
}))

/** Подпись ученику под чипом статуса: своя сдача и оценка. */
function studentNote(a: AssignmentRow): string {
  const parts: string[] = []
  if (a.myStatus === 'submitted' || a.myStatus === 'returned') parts.push('Есть ответ')
  if (a.myGrade != null) parts.push(`оценка: ${a.myGrade}`)
  return parts.join(' · ')
}

function openAssignment(a: AssignmentRow) {
  void navigateTo(`/courses/${course.value?.slug}/assignments/${a.id}`)
}

const columns = computed<TableColumn[]>(() => [
  { key: 'title', label: 'Задание', primary: true, nowrap: true },
  { key: 'groups', label: 'Группы' },
  { key: 'audience', label: 'Для кого', muted: true },
  { key: 'due', label: 'Дедлайн', nowrap: true, muted: true },
  { key: 'status', label: 'Статус' },
  ...(canAssignments.value
    ? [
        { key: 'submissions', label: 'Ответов', muted: true },
        { key: 'actions', label: '', footer: true },
      ]
    : []),
])

const deleteTarget = ref<AssignmentRow | null>(null)

async function confirmDeleteAssignment() {
  const a = deleteTarget.value
  deleteTarget.value = null
  if (!a) return
  assignmentsError.value = ''
  try {
    await $fetch(`/api/courses/${course.value?.slug}/assignments/${a.id}`, { method: 'DELETE' })
    await loadAssignments()
  } catch (e) {
    assignmentsError.value = errText(e, 'Не удалось удалить задание')
  }
}

// --- выдача задания: выбор аудитории — в модалке (?publish=<id>) ---
const publishModal = useRouteModal('publish')
const publishTarget = computed<AssignmentRow | null>(() => {
  const v = publishModal.routeValue.value
  if (!v) return null
  return assignments.value.find(a => a.id === v) ?? null
})
const publishBusy = ref('')

function openPublish(a: AssignmentRow) {
  void publishModal.open(a.id)
}

async function unpublishAssignment(a: AssignmentRow) {
  publishBusy.value = a.id
  assignmentsError.value = ''
  try {
    await $fetch(`/api/courses/${course.value?.slug}/assignments/${a.id}`, {
      method: 'PATCH',
      body: { status: 'draft' },
    })
    await loadAssignments()
  } catch (e) {
    assignmentsError.value = errText(e, 'Не удалось снять задание с выдачи')
  } finally {
    publishBusy.value = ''
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <div class="card">
      <SectionHead>
        Задания
        <template v-if="canAssignments" #actions>
          <IconBtn
            icon="lucide:plus"
            label="Добавить задание"
            @click="navigateTo(`/courses/${course?.slug}/assignments/new`)"
          />
        </template>
      </SectionHead>

      <p v-if="assignmentsError" class="error">{{ assignmentsError }}</p>
      <DataTable
        :rows="assignments"
        :columns="columns"
        row-key="id"
        clickable
        responsive
        empty-text="Заданий пока нет."
        @row-click="openAssignment"
      >
        <template #cell-title="{ row }">
          <strong>{{ row.title }}</strong>
          <span
            v-if="!canAssignments && chatHasUnread(course?.slug ?? '', row.id, row.myLastCommentAt)"
            class="unread-dot"
            title="Есть новые комментарии к сдаче"
          />
        </template>
        <template #cell-groups="{ row }">
          <GroupChips :slug="course?.slug ?? ''" :groups="row.groups ?? []" fallback="—" />
        </template>
        <template #cell-audience="{ row }">
          <template v-if="row.type === 'private'">
            <span v-if="canAssignments && row.audienceNames?.length" class="inline-flex flex-wrap gap-1">
              <span v-for="n in row.audienceNames" :key="n" class="chip chip-accent">{{ n }}</span>
            </span>
            <span v-else class="chip chip-muted">частное</span>
          </template>
          <span v-else class="chip chip-muted">все</span>
        </template>
        <template #cell-due="{ row }">{{ formatDate(row.due) }}</template>
        <template #cell-status="{ row }">
          <span class="chip" :class="row.status === 'published' ? 'chip-accent' : 'chip-muted'">
            {{ row.status === 'published' ? 'Выдано' : 'Не выдано' }}
          </span>
          <div v-if="!canAssignments && studentNote(row)" class="muted text-xs mt-1">
            {{ studentNote(row) }}
          </div>
        </template>
        <template #cell-submissions="{ row }">{{ row.submissionCount }}</template>
        <template #cell-actions="{ row }">
          <IconBtn
            v-if="row.status === 'draft'"
            icon="lucide:send"
            label="Выдать"
            :disabled="publishBusy === row.id"
            @click.stop="openPublish(row)"
          />
          <IconBtn
            v-else
            icon="lucide:eye-off"
            label="Снять с выдачи"
            :disabled="publishBusy === row.id"
            @click.stop="unpublishAssignment(row)"
          />
          <IconBtn
            icon="lucide:pencil"
            label="Редактировать"
            @click.stop="navigateTo(`/courses/${course?.slug}/assignments/${row.id}/edit`)"
          />
          <IconBtn icon="lucide:trash-2" label="Удалить" danger @click.stop="deleteTarget = row" />
        </template>
      </DataTable>
    </div>

    <PublishAssignmentModal
      v-if="publishTarget && course"
      :slug="course.slug"
      :assignment-id="publishTarget.id"
      :title="publishTarget.title"
      @close="publishModal.close()"
      @changed="publishModal.close(); loadAssignments()"
    />

    <ConfirmModal
      v-if="deleteTarget"
      title="Удалить задание?"
      :message="`«${deleteTarget.title}» будет удалено вместе со всеми сдачами и комментариями.`"
      confirm-label="Удалить"
      danger
      @confirm="confirmDeleteAssignment"
      @cancel="deleteTarget = null"
    />
  </div>
  </div>
</template>
