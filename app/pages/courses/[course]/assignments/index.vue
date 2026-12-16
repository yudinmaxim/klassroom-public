<script setup lang="ts">
import { errText } from '#shared/errors'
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

function openAssignment(a: AssignmentRow, e?: MouseEvent) {
  // клик по кнопкам/ссылкам и по колонке действий не открывает строку:
  // на тач-экране палец часто попадает рядом с иконкой
  if (e?.target instanceof Element && e.target.closest('button, a, input, select, textarea, label, .row-actions')) return
  void navigateTo(`/courses/${course.value?.slug}/assignments/${a.id}`)
}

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
      <div v-if="assignments.length" class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Задание</th>
            <th>Группы</th>
            <th>Для кого</th>
            <th>Дедлайн</th>
            <th>Статус</th>
            <th v-if="canAssignments">Ответов</th>
            <th v-if="canAssignments" />
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="a in assignments"
            :key="a.id"
            class="is-clickable"
            tabindex="0"
            @click="openAssignment(a, $event)"
            @keydown.enter.self="openAssignment(a)"
          >
            <td class="whitespace-nowrap">
              <strong>{{ a.title }}</strong>
              <span
                v-if="!canAssignments && chatHasUnread(course?.slug ?? '', a.id, a.myLastCommentAt)"
                class="unread-dot"
                title="Есть новые комментарии к сдаче"
              />
            </td>
            <td>
              <GroupChips :slug="course?.slug ?? ''" :groups="a.groups ?? []" />
            </td>
            <td class="muted">
              <template v-if="a.type === 'private'">
                <template v-if="canAssignments && a.audienceNames?.length">
                  {{ a.audienceNames.join(', ') }}
                </template>
                <template v-else>частное</template>
              </template>
              <template v-else>все</template>
            </td>
            <td class="muted whitespace-nowrap">{{ formatDate(a.due) }}</td>
            <td>
              <span class="chip" :class="a.status === 'published' ? 'chip-accent' : 'chip-muted'">
                {{ a.status === 'published' ? 'Выдано' : 'Не выдано' }}
              </span>
              <div v-if="!canAssignments && studentNote(a)" class="muted text-xs mt-1">
                {{ studentNote(a) }}
              </div>
            </td>
            <td v-if="canAssignments" class="muted">{{ a.submissionCount }}</td>
            <td v-if="canAssignments" class="row-actions">
              <IconBtn
                v-if="a.status === 'draft'"
                icon="lucide:send"
                label="Выдать"
                :disabled="publishBusy === a.id"
                @click.stop="openPublish(a)"
              />
              <IconBtn
                v-else
                icon="lucide:eye-off"
                label="Снять с выдачи"
                :disabled="publishBusy === a.id"
                @click.stop="unpublishAssignment(a)"
              />
              <IconBtn
                icon="lucide:pencil"
                label="Редактировать"
                @click.stop="navigateTo(`/courses/${course?.slug}/assignments/${a.id}/edit`)"
              />
              <IconBtn icon="lucide:trash-2" label="Удалить" danger @click.stop="deleteTarget = a" />
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <p v-else class="muted">Заданий пока нет.</p>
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
