<script setup lang="ts">
import type { GradebookSection } from '#shared/types'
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
      <div class="table-scroll">
        <table class="gradebook">
          <thead>
            <tr>
              <th v-if="s.book.canSeeAll" class="gb-student">Ученик</th>
              <th v-for="a in s.book.assignments" :key="a.id" class="gb-asg" :title="a.due ? `до ${formatDate(a.due)}` : ''">
                <NuxtLink :to="`/courses/${s.course.slug}/assignments/${a.id}`" class="gb-asg-link">
                  <span class="gb-asg-title">{{ a.title }}</span>
                  <span v-if="a.due" class="gb-asg-due">до {{ formatDate(a.due) }}</span>
                </NuxtLink>
              </th>
              <th v-if="s.book.canSeeAll">Средний</th>
            </tr>
          </thead>
          <tbody>
            <!-- учитель: строка на каждого ученика -->
            <template v-if="s.book.canSeeAll">
              <tr v-for="row in s.book.rows" :key="row.student">
                <td class="gb-student">
                  <span class="gb-who">
                    <span class="avatar avatar-xs" aria-hidden="true">{{ (row.name ?? row.student).slice(0, 1).toUpperCase() }}</span>
                    <span class="gb-who-text">
                      <span class="gb-who-name">{{ row.name ?? row.student }}</span>
                      <span class="gb-who-login muted">{{ row.student }}</span>
                    </span>
                  </span>
                </td>
                <td
                  v-for="(c, i) in row.cells"
                  :key="c.assignmentId"
                  :title="cellTitle(c, s.book.assignments[i]!)"
                >
                  <span v-if="c.status === 'returned'" class="gb-badge" :class="c.grade !== null ? 'gb-badge-ok' : 'gb-badge-done'">
                    <template v-if="c.grade !== null">{{ c.grade }}<small v-if="c.maxPoints">/{{ c.maxPoints }}</small></template>
                    <template v-else>✓</template>
                  </span>
                  <span v-else-if="c.status === 'submitted'" class="gb-badge gb-badge-wait">…</span>
                  <span v-else class="text-muted opacity-50">—</span>
                </td>
                <td>
                  <span v-if="rowAverage(row, s.book) !== null" class="text-sm font-semibold" :class="avgClass(rowAverage(row, s.book))">
                    {{ rowAverage(row, s.book) }}%
                  </span>
                  <span v-else class="text-muted opacity-50">—</span>
                </td>
              </tr>
            </template>
            <!-- ученик: одна строка оценок без колонки-метки -->
            <tr v-else-if="s.book.rows[0]">
              <td
                v-for="(c, i) in s.book.rows[0].cells"
                :key="c.assignmentId"
                :title="cellTitle(c, s.book.assignments[i]!)"
              >
                <span v-if="c.status === 'returned'" class="gb-badge" :class="c.grade !== null ? 'gb-badge-ok' : 'gb-badge-done'">
                  <template v-if="c.grade !== null">{{ c.grade }}<small v-if="c.maxPoints">/{{ c.maxPoints }}</small></template>
                  <template v-else>✓</template>
                </span>
                <span v-else-if="c.status === 'submitted'" class="gb-badge gb-badge-wait">…</span>
                <span v-else class="text-muted opacity-50">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </PageShell>
</template>
