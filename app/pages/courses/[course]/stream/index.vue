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
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }]
    : [{ label: 'Курсы', to: '/' }]
})

const posts = ref<StreamPost[]>([])
const error = ref('')
const text = ref('')
const busy = ref(false)
const postGroups = ref<string[]>([PUBLIC_GROUP])

const canManage = computed(() => Boolean(coursePageData.value?.canManage))
const { myGroupIds } = useCourseGroups(slug)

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

const { openThread } = useStreamChat()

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
  if (!slug.value || !text.value.trim() || busy.value) return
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
      <div class="card stream-composer">
        <div class="row" style="gap: var(--space-2); align-items: flex-end;">
          <textarea
            v-model="text"
            rows="2"
            placeholder="Сообщение для курса…"
            style="flex: 1;"
          />
          <button class="primary" :disabled="busy || !text.trim()" @click="send">
            {{ busy ? '…' : 'Отправить' }}
          </button>
        </div>
        <div style="margin-top: var(--space-2);">
          <GroupField v-model="postGroups" :slug="slug" />
        </div>
        <p v-if="error" class="error">{{ error }}</p>
      </div>

      <div class="row" style="gap: var(--space-1-5); margin: var(--space-3) 0;">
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
        class="card"
        style="margin-bottom: var(--space-2-5); padding: var(--space-3) var(--space-3-5);"
      >
        <div class="row" style="align-items: center; justify-content: space-between;">
          <p class="muted" style="margin: 0 0 var(--space-1); font-size: var(--text-xs);">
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
    </div>
  </div>
</template>

<style scoped>
/* Композер ленты — плавающая панель внизу экрана, всегда на виду.
   Центрируем по контентной колонке: сайдбар 200px + половина остатка. */
.course-content { padding-bottom: 220px; }
.stream-composer {
  position: fixed;
  bottom: var(--space-4);
  left: calc(50vw + 100px);
  transform: translateX(-50%);
  width: min(720px, calc(100vw - 264px));
  z-index: 15;
}
@media (max-width: 800px) {
  .stream-composer {
    left: 50%;
    width: calc(100vw - 32px);
  }
}
.unread-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--danger);
  margin-left: var(--space-1-5);
  vertical-align: middle;
}
</style>
