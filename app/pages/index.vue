<script setup lang="ts">
import { placeholderCover } from '~/utils/placeholder-cover'

const { data: me } = await useFetch('/api/auth/me', { key: 'me' })
if (!me.value?.user) {
  // гостям на главной нечего смотреть — сразу на вход
  await navigateTo('/login', { replace: true })
}

const { data } = await useFetch('/api/courses')
const crumbs = useBreadcrumbs()
crumbs.value = [{ label: 'Курсы' }]
const user = computed(() => me.value?.user ?? null)
const courses = computed(() => data.value?.courses ?? [])
const canCreate = computed(() => user.value?.role === 'teacher' || user.value?.role === 'admin')

const stats = computed(() => {
  const list = courses.value
  const teaching = user.value ? list.filter(c => c.teacher === user.value!.username).length : 0
  return {
    total: list.length,
    students: list.reduce((s, c) => s + c.studentCount, 0),
    teaching,
  }
})

const showForm = ref(false)
</script>

<template>
  <PageShell v-if="user">
    <template #title>Добро пожаловать, {{ user.pseudonym }}</template>
    <template #actions>
      <button v-if="canCreate" class="primary" @click="showForm = true">
        Создать курс
      </button>
    </template>

    <p class="muted dash-sub">Ваши курсы и учебное пространство</p>

    <div class="stats-grid">
      <div class="stat-card">
        <span class="stat-value">{{ stats.total }}</span>
        <span class="stat-label">Курсов</span>
      </div>
      <div class="stat-card">
        <span class="stat-value">{{ stats.students }}</span>
        <span class="stat-label">Учеников суммарно</span>
      </div>
      <div v-if="user.role !== 'student'" class="stat-card">
        <span class="stat-value">{{ stats.teaching }}</span>
        <span class="stat-label">Веду я</span>
      </div>
    </div>

    <div v-if="courses.length" class="courses-grid">
      <NuxtLink
        v-for="c in courses"
        :key="c.slug"
        :to="`/courses/${c.slug}`"
        class="course-card"
      >
        <img
          class="course-cover"
          :src="c.cover ? `/api/courses/${c.slug}/cover` : placeholderCover(c.title)"
          alt=""
        >
        <div class="course-card-body">
          <div class="course-card-head">
            <strong class="course-title">{{ c.title }}</strong>
            <span class="tip">
              <span class="icon-btn course-open" aria-hidden="true">
                <Icon name="lucide:arrow-right" />
              </span>
            </span>
          </div>
          <div class="course-meta">
            <span class="muted">{{ c.teacher }}</span>
            <span class="course-count">{{ c.studentCount }} уч.</span>
          </div>
        </div>
      </NuxtLink>
    </div>
    <p v-else class="muted">
      {{ canCreate ? 'Курсов пока нет — создайте первый.' : 'Вас пока не зачислили ни на один курс.' }}
    </p>

    <CoursePanel
      v-if="showForm"
      @close="showForm = false"
      @saved="(slug) => navigateTo(`/courses/${slug}`)"
    />
  </PageShell>
</template>

<style scoped>
.dash-sub { margin: calc(var(--space-1-5) * -1) 0 var(--space-5); font-size: var(--text-md); }

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-3-5);
  margin-bottom: var(--space-5);
}
.stat-card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  padding: var(--space-4) var(--space-5);
  box-shadow: 0 1px 3px rgba(35, 42, 53, 0.05);
  display: flex;
  flex-direction: column;
  gap: var(--space-0-5);
}
.stat-value { font-size: var(--text-4xl); font-weight: 700; color: var(--accent); }
.stat-label { font-size: var(--text-sm); color: var(--muted); }

.courses-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-3-5);
}
.course-card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  padding: 0;
  overflow: hidden;
  text-decoration: none;
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(35, 42, 53, 0.05);
  transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease;
}
/* обложка: те же пропорции, что у баннера на странице курса (~4:1) */
.course-cover {
  display: block;
  width: 100%;
  aspect-ratio: 4 / 1;
  object-fit: cover;
}
.course-card-body { padding: var(--space-3) var(--space-5) var(--space-4); }
.course-card:hover {
  box-shadow: 0 4px 14px rgba(0, 144, 192, 0.14);
  transform: translateY(-1px);
}
.course-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2-5);
  margin-bottom: var(--space-2);
}
.course-title {
  font-size: var(--text-lg);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.course-open { color: var(--muted); }
.course-card:hover .course-open { color: var(--accent); }
.course-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: var(--text-sm);
}
.course-count {
  color: var(--accent);
  font-weight: 600;
  white-space: nowrap;
}
</style>
