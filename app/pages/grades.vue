<script setup lang="ts">
import type { GradebookSection } from '#shared/types'
import type { TableColumn } from '~/utils/table'
import { errText } from '#shared/errors'
import { useBreadcrumbs } from '~/composables/useBreadcrumbs'
import { onNotification } from '~/composables/useNotifications'

const crumbs = useBreadcrumbs()
crumbs.value = [{ label: 'Оценки' }]

const { data: me } = await useFetch('/api/auth/me', { key: 'me' })
if (!me.value?.user) await navigateTo('/login', { replace: true })

const sections = ref<GradebookSection[]>([])
const courses = ref<{ slug: string, title: string }[]>([])
const error = ref('')
const filterCourse = ref('')

const visibleSections = computed(() =>
  filterCourse.value ? sections.value.filter(s => s.course.slug === filterCourse.value) : sections.value,
)

// на мобильном фильтр открывается bottom sheet'ом (SelectSheet)
const courseOptions = computed(() => [
  { value: '', label: 'Все курсы' },
  ...courses.value.map(c => ({ value: c.slug, label: c.title })),
])

const exportAvailable = computed(() => visibleSections.value.some(s => s.book.canSeeAll))

function exportUrl(format: 'csv' | 'md') {
  const params = new URLSearchParams({ format })
  if (filterCourse.value) params.set('course', filterCourse.value)
  return `/api/grades/export?${params}`
}

async function load() {
  try {
    sections.value = await $fetch<GradebookSection[]>('/api/grades')
    courses.value = sections.value.map(s => s.course)
  } catch (e) {
    error.value = errText(e, 'Не удалось загрузить оценки')
  }
}
onMounted(load)

// live-обновление: оценки/сдачи по любому курсу
onMounted(() => onNotification((n) => {
  if (n.type === 'submission.graded' || n.type === 'submission.created' || n.type === 'roster.changed') {
    void load()
  }
}))

function cellTitle(c: GradebookSection['book']['rows'][number]['cells'][number], a: GradebookSection['book']['assignments'][number]) {
  const parts = [a.title]
  if (a.due) parts.push(`до ${formatDate(a.due)}`)
  if (c.submittedAt) parts.push(`сдано ${new Date(c.submittedAt).toLocaleString('ru')}`)
  if (c.updatedAt && c.status === 'returned') parts.push(`проверено ${new Date(c.updatedAt).toLocaleString('ru')}`)
  return parts.join(' · ')
}

/** Средний балл строки: среднее (grade/maxPoints*100) по проверенным работам. */
function rowAverage(row: GradebookSection['book']['rows'][number], book: GradebookSection['book']) {
  const parts: number[] = []
  row.cells.forEach((c, i) => {
    const a = book.assignments[i]
    if (c.status !== 'returned' || c.grade === null) return
    parts.push(a?.maxPoints ? (c.grade / a.maxPoints) * 100 : c.grade)
  })
  if (!parts.length) return null
  return Math.round(parts.reduce((s, v) => s + v, 0) / parts.length)
}

function avgClass(avg: number | null) {
  if (avg === null) return ''
  if (avg >= 80) return 'text-ok'
  if (avg >= 55) return 'text-accent'
  return 'text-danger'
}

// --- матрица ведомости на общем DataTable (без мобильных карточек) ---
type Book = GradebookSection['book']
type BookRow = Book['rows'][number]
type BookCell = BookRow['cells'][number]

const rowKey = (row: BookRow) => row.student
function gradeColumns(s: GradebookSection): TableColumn[] {
  const cols: TableColumn[] = []
  if (s.book.canSeeAll) cols.push({ key: 'student', label: 'Ученик', class: 'gb-student' })
  s.book.assignments.forEach((a, i) => cols.push({ key: `a${i}`, label: a.title, class: 'gb-asg' }))
  if (s.book.canSeeAll) cols.push({ key: 'avg', label: 'Средний' })
  return cols
}
function gradeRows(s: GradebookSection): BookRow[] {
  return s.book.canSeeAll ? s.book.rows : s.book.rows.slice(0, 1)
}
function cellOf(row: BookRow, key: string): BookCell | null {
  return /^a\d+$/.test(key) ? (row.cells[Number(key.slice(1))] ?? null) : null
}
function asgOf(s: GradebookSection, key: string) {
  return /^a\d+$/.test(key) ? s.book.assignments[Number(key.slice(1))] : undefined
}
</script>

<template>
  <PageShell>
    <template #title>Оценки</template>
    <template #actions>
      <SelectSheet
        v-model="filterCourse"
        :options="courseOptions"
        label="Фильтр по курсу"
        title="Курс"
        button-class="w-full"
      />
      <div v-if="exportAvailable" class="flex items-center gap-2 max-sm:w-full">
        <span class="muted">Экспорт:</span>
        <a class="small" :href="exportUrl('csv')">CSV</a>
        <a class="small" :href="exportUrl('md')">MD</a>
      </div>
    </template>

    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="!visibleSections.length" class="muted">Нет курсов с опубликованными заданиями.</p>

    <div v-for="s in visibleSections" :key="s.course.slug" class="card px-5 pt-5 pb-2-5">
      <div class="mb-3">
        <h2 class="m-0">
          Курс: <NuxtLink :to="`/courses/${s.course.slug}`">{{ s.course.title }}</NuxtLink>
        </h2>
        <span v-if="s.book.canSeeAll" class="text-sm text-muted">
          Учеников: {{ s.book.rows.length }}
        </span>
      </div>
      <DataTable
        :rows="gradeRows(s)"
        :columns="gradeColumns(s)"
        :row-key="rowKey"
        table-class="gradebook"
        empty-text="Нет данных"
      >
        <template #head="{ column }">
          <template v-if="asgOf(s, column.key)">
            <NuxtLink :to="`/courses/${s.course.slug}/assignments/${asgOf(s, column.key)!.id}`" class="gb-asg-link">
              <span class="gb-asg-title">{{ asgOf(s, column.key)!.title }}</span>
              <span v-if="asgOf(s, column.key)!.due" class="gb-asg-due">до {{ formatDate(asgOf(s, column.key)!.due!) }}</span>
            </NuxtLink>
          </template>
          <template v-else>{{ column.label }}</template>
        </template>
        <template #cell="{ row, column }">
          <template v-if="column.key === 'student'">
            <span class="gb-who">
              <span class="avatar avatar-xs" aria-hidden="true">{{ (row.name ?? row.student).slice(0, 1).toUpperCase() }}</span>
              <span class="gb-who-text">
                <span class="gb-who-name">{{ row.name ?? row.student }}</span>
                <span class="gb-who-login muted">{{ row.student }}</span>
              </span>
            </span>
          </template>
          <template v-else-if="column.key === 'avg'">
            <span v-if="rowAverage(row, s.book) !== null" class="text-sm font-semibold" :class="avgClass(rowAverage(row, s.book))">
              {{ rowAverage(row, s.book) }}%
            </span>
            <span v-else class="text-muted opacity-50">—</span>
          </template>
          <template v-else-if="cellOf(row, column.key)">
            <span :title="cellTitle(cellOf(row, column.key)!, asgOf(s, column.key)!)">
              <span v-if="cellOf(row, column.key)!.status === 'returned'" class="gb-badge" :class="cellOf(row, column.key)!.grade !== null ? 'gb-badge-ok' : 'gb-badge-done'">
                <template v-if="cellOf(row, column.key)!.grade !== null">{{ cellOf(row, column.key)!.grade }}<small v-if="cellOf(row, column.key)!.maxPoints">/{{ cellOf(row, column.key)!.maxPoints }}</small></template>
                <template v-else>✓</template>
              </span>
              <span v-else-if="cellOf(row, column.key)!.status === 'submitted'" class="gb-badge gb-badge-wait">…</span>
              <span v-else class="text-muted opacity-50">—</span>
            </span>
          </template>
        </template>
      </DataTable>
    </div>
  </PageShell>
</template>
