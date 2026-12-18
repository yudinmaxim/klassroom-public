<script setup lang="ts">
import type { CourseSummary, StreamFeedPost } from '#shared/types'
import { errText } from '#shared/errors'
import { useBreadcrumbs } from '~/composables/useBreadcrumbs'
import { onNotification } from '~/composables/useNotifications'
import { useStreamChat, streamHasUnread } from '~/composables/useStreamChat'

const crumbs = useBreadcrumbs()
crumbs.value = [{ label: 'Лента' }]

const { data: me } = await useFetch('/api/auth/me', { key: 'me' })
if (!me.value?.user) await navigateTo('/login', { replace: true })

const posts = ref<StreamFeedPost[]>([])
const courses = ref<CourseSummary[]>([])
const error = ref('')
const text = ref('')
const courseSlug = ref('')
const filterCourse = ref('')
const busy = ref(false)

const { openThreadRoute: openThread } = useStreamChat()

const visiblePosts = computed(() =>
  filterCourse.value ? posts.value.filter(p => p.course === filterCourse.value) : posts.value,
)

// на мобильном фильтр открывается bottom sheet'ом (SelectSheet)
const courseOptions = computed(() => [
  { value: '', label: 'Все курсы' },
  ...courses.value.map(c => ({ value: c.slug, label: c.title })),
])

async function load() {
  try {
    posts.value = await $fetch<StreamFeedPost[]>('/api/stream')
  } catch (e) {
    error.value = errText(e, 'Не удалось загрузить ленту')
  }
}
async function loadCourses() {
  try {
    const res = await $fetch<{ courses: CourseSummary[] }>('/api/courses')
    courses.value = res.courses
    if (!courseSlug.value && courses.value.length) courseSlug.value = courses.value[0]!.slug
  } catch { /* нет курсов — форма скрыта */ }
}
onMounted(() => {
  void load()
  void loadCourses()
})

// live-обновление: новый пост или комментарий в любом доступном курсе
onMounted(() => onNotification((n) => {
  if (n.type === 'stream.posted' || n.type === 'stream.comment.created') void load()
}))

async function send() {
  if (!courseSlug.value || !text.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/stream', {
      method: 'POST',
      body: { course: courseSlug.value, text: text.value },
    })
    text.value = ''
    await load()
  } catch (e) {
    error.value = errText(e)
  } finally {
    busy.value = false
  }
}

function openPostChat(p: StreamFeedPost) {
  openThread({
    slug: p.course,
    pid: p.id,
    label: `${p.author} — ${p.text.slice(0, 40)}${p.text.length > 40 ? '…' : ''}`,
  })
}
</script>

<template>
  <PageShell>
    <template #title>Лента</template>
    <template #actions>
      <SelectSheet
        v-model="filterCourse"
        :options="courseOptions"
        label="Фильтр по курсу"
        title="Курс"
        button-class="w-full"
      />
    </template>

    <div v-if="courses.length" class="card mb-3-5">
      <div class="row gap-2 items-end flex-wrap">
        <label class="grow-0 shrink-0 basis-[220px] max-sm:basis-full">
          Курс
          <SelectMenu
            v-model="courseSlug"
            :options="courses.map(c => ({ value: c.slug, label: c.title }))"
            label="Курс"
          />
        </label>
        <textarea
          v-model="text"
          rows="2"
          placeholder="Сообщение…"
          class="flex-1 min-w-0"
        />
        <button class="primary" :disabled="busy || !text.trim()" @click="send">
          {{ busy ? '…' : 'Отправить' }}
        </button>
      </div>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
    <p v-else class="muted">Нет доступных курсов — <NuxtLink to="/">выберите курс</NuxtLink>.</p>

    <p v-if="error && !courses.length" class="error">{{ error }}</p>
    <p v-if="!visiblePosts.length && courses.length" class="muted">Пока тихо — первый пост за вами.</p>

    <div
      v-for="p in visiblePosts"
      :key="`${p.course}/${p.id}`"
      class="card mb-2-5 py-3 px-3-5"
    >
      <div class="row items-center justify-between">
        <p class="muted mb-1 text-xs">
          <NuxtLink :to="`/courses/${p.course}`">{{ p.courseTitle }}</NuxtLink>
          · {{ p.author }} · {{ new Date(p.createdAt).toLocaleString('ru') }}
        </p>
        <button class="small shrink-0 whitespace-nowrap" @click="openPostChat(p)">
          Обсуждение
          <span
            v-if="streamHasUnread(p.course, p.id, p.lastCommentAt)"
            class="unread-dot"
          />
        </button>
      </div>
      <MdBody :html="p.html" />
    </div>
  </PageShell>
</template>
