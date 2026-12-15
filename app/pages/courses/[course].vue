<script setup lang="ts">
/**
 * Лейаут раздела курса: заголовок + вкладки (часть пути) + <NuxtPage/>.
 * Вкладки: /courses/<slug> — Информация, /topics, /assignments, /students.
 * Дочерние страницы рендерят только контент своей вкладки/сущности
 * (маркup: .course-content + опциональный .page-foot соседним узлом).
 */
import { courseContextKey } from '~/composables/useCourseContext'
import type { CoursePageData } from '#shared/types'

const route = useRoute()
const router = useRouter()
const slug = computed(() => String(route.params.course))

const { data: coursePageData, refresh, error: loadError } = await useFetch<CoursePageData>(
  `/api/courses/${slug.value}`,
  { key: `course-${slug.value}` },
)
if (loadError.value) {
  throw createError({ statusCode: 404, statusMessage: 'Курс не найден', fatal: true })
}

provide(courseContextKey, {
  data: coursePageData,
  refresh: () => refresh().then(() => {}),
})

const courseData = computed(() => coursePageData.value)
const canViewRoster = computed(() => Boolean(courseData.value?.canViewRoster))
const canViewAttendance = computed(() => Boolean(courseData.value?.canViewAttendance))

interface TabDef { id: string, label: string, to: string }
const tabs = computed<TabDef[]>(() => {
  const base = `/courses/${slug.value}`
  return [
    { id: 'info', label: 'Информация', to: base },
    { id: 'topics', label: 'Темы', to: `${base}/topics` },
    { id: 'assignments', label: 'Задания', to: `${base}/assignments` },
    { id: 'stream', label: 'Лента', to: `${base}/stream` },
    ...(courseData.value?.canViewSchedule ? [{ id: 'schedule', label: 'Расписание', to: `${base}/schedule` }] : []),
    ...(canViewRoster.value ? [{ id: 'students', label: 'Учащиеся', to: `${base}/students` }] : []),
    ...(canViewAttendance.value ? [{ id: 'attendance', label: 'Посещаемость', to: `${base}/attendance` }] : []),
    ...(courseData.value?.canManage ? [{ id: 'groups', label: 'Группы', to: `${base}/groups` }] : []),
  ]
})

const activeTab = computed(() => {
  const path = route.path
  const sorted = [...tabs.value].sort((a, b) => b.to.length - a.to.length)
  return sorted.find(t => path === t.to || path.startsWith(`${t.to}/`))?.id ?? 'info'
})

// Свайп по контенту переключает вкладки, но только на «корне» вкладки:
// внутри темы/задания/редактора навигация по свайпу мешала бы чтению и вводу.
const tabIndex = computed(() => tabs.value.findIndex(t => t.id === activeTab.value))
const atTabRoot = computed(() => tabs.value[tabIndex.value]?.to === route.path)
const courseBodyEl = ref<HTMLElement | null>(null)
function goTab(dir: -1 | 1) {
  const tab = tabs.value[tabIndex.value + dir]
  if (tab) void router.push(tab.to)
}
useHorizontalSwipe(courseBodyEl, {
  enabled: () => atTabRoot.value,
  onSwipe: goTab,
})

// «Учащиеся» недоступна без courses.roster.view — редирект на «Информацию»
const studentsTo = computed(() => `/courses/${slug.value}/students`)
watchEffect(() => {
  if (route.path === studentsTo.value && !canViewRoster.value) {
    void router.replace(`/courses/${slug.value}`)
  }
})

const fullWidth = usePageFullWidth()

// оглавление тем — только на странице просмотра темы (/topics/<id>,
// не на списке /topics, не на /topics/new и не на /topics/<id>/edit)
const inTopic = computed(() => route.path.includes('/topics/'))
const isEditPage = computed(() => route.path.endsWith('/edit'))
const showToc = computed(() => {
  const t = route.params.id
  return inTopic.value && !isEditPage.value
    && typeof t === 'string' && t.length > 0 && t !== 'new'
})
const topicId = computed(() => (inTopic.value && route.params.id ? String(route.params.id) : undefined))

// панель заданий — только на странице просмотра задания (/assignments/<id>,
// не на списке /assignments и не на /assignments/new)
const inAssignment = computed(() => route.path.includes('/assignments/'))
const showAssignmentsToc = computed(() => {
  const id = route.params.id
  return inAssignment.value && !isEditPage.value
    && typeof id === 'string' && id.length > 0 && id !== 'new'
})
const assignmentId = computed(() => (inAssignment.value && route.params.id ? String(route.params.id) : undefined))

// панель групп (GroupsToc) — только на странице группы /groups/<id>
const hasGroupToc = computed(() =>
  route.path.includes('/groups/') && typeof route.params.id === 'string' && route.params.id.length > 0,
)
const groupId = computed(() =>
  (hasGroupToc.value && route.params.id ? String(route.params.id) : undefined),
)

// любая плавающая TOC-панель → резервируем под неё место слева (.page.has-toc)
const hasToc = computed(() => showToc.value || showAssignmentsToc.value || hasGroupToc.value)
</script>

<template>
  <div class="page" :class="{ 'is-full': fullWidth, 'has-toc': hasToc }">
    <header class="page-head">
      <h1 class="page-title">{{ courseData?.course?.title ?? '…' }}</h1>
    </header>

    <nav class="tabs">
      <NuxtLink
        v-for="tab in tabs"
        :key="tab.id"
        :to="tab.to"
        :class="{ active: activeTab === tab.id }"
      >
        {{ tab.label }}
      </NuxtLink>
    </nav>

    <TopicsToc v-if="showToc" :course-slug="slug" :active-id="topicId" />
    <AssignmentsToc v-if="showAssignmentsToc" :course-slug="slug" :active-id="assignmentId" />
    <GroupsToc v-if="hasGroupToc" :course-slug="slug" :active-gid="groupId" />

    <div ref="courseBodyEl" class="course-body">
      <NuxtPage />
    </div>
  </div>
</template>
