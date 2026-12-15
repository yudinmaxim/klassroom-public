<script setup lang="ts">
import type { StreamPost } from '#shared/types'
import { PUBLIC_GROUP } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { useCourseGroups } from '~/composables/useCourseGroups'
import { onNotification } from '~/composables/useNotifications'
import { useStreamChat, streamHasUnread } from '~/composables/useStreamChat'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const slug = computed(() => course.value?.slug ?? '')

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Лента' }]
    : [{ label: 'Курсы', to: '/' }]
})

const posts = ref<StreamPost[]>([])
const error = ref('')
const text = ref('')
const busy = ref(false)
const postGroups = ref<string[]>([PUBLIC_GROUP])

const canManage = computed(() => Boolean(coursePageData.value?.canManage))
const { myGroupIds } = useCourseGroups(slug)

// таймер до следующего сообщения: сервер разрешает один пост раз в 5 минут
const POST_COOLDOWN_MS = 5 * 60 * 1000
const { data: meData } = useFetch<{ user?: { username?: string } }>('/api/auth/me', { key: 'me' })

const mounted = ref(false)
const now = ref(0)
let tick: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  mounted.value = true
  now.value = Date.now()
  tick = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => { if (tick) clearInterval(tick) })

/** Время последнего своего поста в этой ленте (мс) или 0. */
const myLastPostAt = computed(() => {
  const name = meData.value?.user?.username
  if (!name) return 0
  let last = 0
  for (const p of posts.value) {
    if (p.author !== name) continue
    const at = Date.parse(p.createdAt)
    if (at > last) last = at
  }
  return last
})

// 429 мог прийти раньше, чем пост появился в списке, — держим паузу из ответа
const blockedUntil = ref(0)
const cooldownSecs = computed(() => {
  if (!mounted.value) return 0
  const until = Math.max(myLastPostAt.value + POST_COOLDOWN_MS, blockedUntil.value)
  return Math.max(0, Math.ceil((until - now.value) / 1000))
})
const cooldownText = computed(() =>
  `${Math.floor(cooldownSecs.value / 60)}:${String(cooldownSecs.value % 60).padStart(2, '0')}`,
)

// фильтр ленты: объединённая / общая / групповая
type FeedFilter = 'all' | 'public' | 'group'
const feedFilter = ref<FeedFilter>('all')
const filteredPosts = computed(() => {
  if (feedFilter.value === 'public') {
    return posts.value.filter(p => (p.groups ?? []).includes(PUBLIC_GROUP))
  }
  if (feedFilter.value === 'group') {
    return posts.value.filter((p) => {
      const g = p.groups ?? []
      if (g.some(id => myGroupIds.value.has(id))) return true
      // менеджер видит все групповые посты, даже не состоя в группах
      return canManage.value && g.some(id => id !== PUBLIC_GROUP)
    })
  }
  return posts.value
})

const { openThreadRoute: openThread } = useStreamChat()

async function load() {
  if (!slug.value) return
  try {
    posts.value = await $fetch<StreamPost[]>(`/api/courses/${slug.value}/stream`)
  } catch (e) {
    error.value = errText(e, 'Не удалось загрузить ленту')
  }
}
watch(slug, () => { void load() }, { immediate: true })

// live-обновление: новый пост или комментарий в этой ленте
onMounted(() => onNotification((n) => {
  if (n.course === slug.value && (n.type === 'stream.posted' || n.type === 'stream.comment.created')) {
    void load()
  }
}))

async function send() {
  if (!slug.value || !text.value.trim() || busy.value || cooldownSecs.value > 0) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/stream`, {
      method: 'POST',
      body: { text: text.value, groups: postGroups.value },
    })
    text.value = ''
    postGroups.value = [PUBLIC_GROUP]
    await load()
  } catch (e) {
    const retry = (e as { data?: { data?: { retryAfter?: number } } }).data?.data?.retryAfter
    if (retry) blockedUntil.value = Date.now() + retry * 1000
    error.value = errText(e)
  } finally {
    busy.value = false
  }
}

function openPostChat(p: StreamPost) {
  openThread({
    slug: slug.value,
    pid: p.id,
    label: `${p.author} — ${p.text.slice(0, 40)}${p.text.length > 40 ? '…' : ''}`,
  })
}
</script>

<template>
  <div class="course-page">
    <div class="course-content">
      <div class="row gap-1-5 my-3">
        <button
          v-for="f in ([['all', 'Объединённая'], ['public', 'Общая'], ['group', 'Групповая']] as const)"
          :key="f[0]"
          class="small"
          :class="{ primary: feedFilter === f[0] }"
          @click="feedFilter = f[0]"
        >
          {{ f[1] }}
        </button>
      </div>

      <p v-if="!filteredPosts.length" class="muted">
        {{ posts.length ? 'В этом фильтре пусто.' : 'Пока тихо — первый пост за вами.' }}
      </p>

      <div
        v-for="p in filteredPosts"
        :key="p.id"
        class="card mb-2-5 py-3 px-3-5"
      >
        <div class="row items-center justify-between">
          <p class="muted mb-1 text-xs">
            {{ p.author }} · {{ new Date(p.createdAt).toLocaleString('ru') }}
            <GroupChips :slug="slug" :groups="p.groups" />
          </p>
          <button class="small" @click="openPostChat(p)">
            Обсуждение
            <span
              v-if="streamHasUnread(slug, p.id, p.lastCommentAt)"
              class="unread-dot"
            />
          </button>
        </div>
        <MdBody :html="p.html" />
      </div>

      <!-- Композер прилипает к низу контентной колонки при прокрутке -->
      <div class="card sticky bottom-4 z-15 mt-3">
        <div class="row gap-2 items-end">
          <textarea
            v-model="text"
            rows="2"
            placeholder="Сообщение для курса…"
            class="flex-1"
          />
          <button class="primary" :disabled="busy || !text.trim() || cooldownSecs > 0" @click="send">
            {{ busy ? '…' : 'Отправить' }}
          </button>
        </div>
        <p v-if="cooldownSecs > 0" class="muted text-xs mt-2">
          Следующее сообщение можно отправить через {{ cooldownText }}
        </p>
        <div class="mt-2">
          <GroupField v-model="postGroups" :slug="slug" />
        </div>
        <p v-if="error" class="error">{{ error }}</p>
      </div>
    </div>
  </div>
</template>
