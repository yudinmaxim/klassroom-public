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

// Форма создания курса — ?course=new
const courseModal = useRouteModal('course')
</script>

<template>
  <PageShell v-if="user">
    <template #title>Добро пожаловать, {{ user.pseudonym }}</template>
    <template #actions>
      <button v-if="canCreate" class="primary" @click="courseModal.open('new')">
        Создать курс
      </button>
    </template>

    <p class="muted -mt-1-5 mb-5 text-md">Ваши курсы и учебное пространство</p>

    <div class="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3-5 mb-5">
      <div class="bg-card border border-line rounded-card px-5 py-4 shadow-[0_1px_3px_rgba(35,42,53,0.05)] flex flex-col gap-0-5">
        <span class="text-4xl font-bold text-accent">{{ stats.total }}</span>
        <span class="text-sm text-muted">Курсов</span>
      </div>
      <div class="bg-card border border-line rounded-card px-5 py-4 shadow-[0_1px_3px_rgba(35,42,53,0.05)] flex flex-col gap-0-5">
        <span class="text-4xl font-bold text-accent">{{ stats.students }}</span>
        <span class="text-sm text-muted">Учеников суммарно</span>
      </div>
      <div v-if="user.role !== 'student'" class="bg-card border border-line rounded-card px-5 py-4 shadow-[0_1px_3px_rgba(35,42,53,0.05)] flex flex-col gap-0-5">
        <span class="text-4xl font-bold text-accent">{{ stats.teaching }}</span>
        <span class="text-sm text-muted">Веду я</span>
      </div>
    </div>

    <div v-if="courses.length" class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3-5">
      <NuxtLink
        v-for="c in courses"
        :key="c.slug"
        :to="`/courses/${c.slug}`"
        class="group bg-card border border-line rounded-card p-0 overflow-hidden no-underline text-ink shadow-[0_1px_3px_rgba(35,42,53,0.05)] transition-[border-color,box-shadow,transform] duration-150 hover:shadow-[0_4px_14px_rgba(0,144,192,0.14)] hover:-translate-y-px"
      >
        <img
          class="block w-full aspect-[4/1] object-cover"
          :src="c.cover ? `/api/courses/${c.slug}/cover` : placeholderCover(c.title)"
          alt=""
        >
        <div class="px-5 pt-3 pb-4">
          <div class="flex items-center justify-between gap-2-5 mb-2">
            <strong class="text-lg truncate">{{ c.title }}</strong>
            <span class="tip">
              <span class="icon-btn text-muted group-hover:text-accent" aria-hidden="true">
                <Icon name="lucide:arrow-right" />
              </span>
            </span>
          </div>
          <div class="flex items-center justify-between gap-2 text-sm">
            <span class="muted">{{ c.teacher }}</span>
            <span class="text-accent font-semibold whitespace-nowrap">{{ c.studentCount }} уч.</span>
          </div>
        </div>
      </NuxtLink>
    </div>
    <p v-else class="muted">
      {{ canCreate ? 'Курсов пока нет — создайте первый.' : 'Вас пока не зачислили ни на один курс.' }}
    </p>

    <CoursePanel
      v-if="courseModal.routeValue.value"
      @close="courseModal.close"
      @saved="(slug) => navigateTo(`/courses/${slug}`)"
    />
  </PageShell>
</template>
