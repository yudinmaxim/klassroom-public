<script setup lang="ts">
import type { SubmissionComment } from '#shared/types'
import { errText, retryAfterSecs } from '#shared/errors'
import { onNotification } from '~/composables/useNotifications'
import { useSubmissionChat, markChatSeen } from '~/composables/useSubmissionChat'

/**
 * Боковая панель-чата по треду сдачи. Монтируется в app.vue — живёт
 * при навигации; закрывается явным × или кликом вне панели.
 */
const { open, ctx, closeThread, openThread, chatKey, chatRoute } = useSubmissionChat()

const title = computed(() =>
  `Обсуждение${ctx.value?.label ? ` — ${ctx.value.label}` : ''}`,
)

// ?chat=w.<slug>.<aid>.<username> — deep-link и «Назад» открывают/закрывают тред.
// Если тред уже открыт этим UI (label сохранён в ctx) — не переоткрываем.
watch(chatRoute.routeValue, (v) => {
  if (v?.startsWith('w.')) {
    const parts = v.split('.')
    const slug = parts[1]
    const aid = parts[2]
    const username = decodeURIComponent(parts.slice(3).join('.'))
    if (slug && aid && username && (!ctx.value || chatKey(ctx.value) !== `${slug}/${aid}/${username}`)) {
      openThread({ slug, aid, username })
    }
  } else {
    closeThread()
  }
}, { immediate: true })

/**
 * Закрытие: сразу прячем панель, затем чистим query.
 * Если навигация назад не удалась, модалка всё равно закрыта.
 */
function closeChat() {
  closeThread()
  void chatRoute.close()
}

// Esc закрывает модалку
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) closeChat()
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

const comments = ref<SubmissionComment[]>([])
const text = ref('')
const busy = ref(false)
const error = ref('')
const listEl = ref<HTMLElement | null>(null)

// таймер до следующего сообщения: сервер разрешает одно сообщение в треде раз в 5 минут
const { data: meData } = useFetch<{ user?: { username?: string } }>('/api/auth/me', { key: 'me' })
const myLastCommentAt = computed(() => {
  const name = meData.value?.user?.username
  if (!name) return 0
  let last = 0
  for (const c of comments.value) {
    if (c.author !== name) continue
    const at = Date.parse(c.createdAt)
    if (at > last) last = at
  }
  return last
})
// то же окно, что и у серверного лимита комментариев (минута)
const { secs: cooldownSecs, text: cooldownText, blockFor, reset: resetCooldown } = useSendCooldown(() => myLastCommentAt.value, 60 * 1000)

async function load() {
  if (!ctx.value) return
  try {
    comments.value = await $fetch<SubmissionComment[]>(
      `/api/courses/${ctx.value.slug}/assignments/${ctx.value.aid}/submissions/${ctx.value.username}/comments`,
    )
    await nextTick()
    listEl.value?.scrollTo({ top: listEl.value.scrollHeight })
  } catch { comments.value = [] }
}

// перезагрузка при смене контекста и live-событиях по этому треду
watch(() => ctx.value && `${ctx.value.slug}/${ctx.value.aid}/${ctx.value.username}`, () => {
  text.value = ''
  error.value = ''
  resetCooldown()
  void load()
})
onNotification((n) => {
  if (!ctx.value || n.type !== 'comment.created') return
  if (n.course === ctx.value.slug && n.username === ctx.value.username && n.url?.includes(ctx.value.aid)) {
    void load()
  }
})

async function send() {
  if (!ctx.value || !text.value.trim() || busy.value || cooldownSecs.value > 0) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(
      `/api/courses/${ctx.value.slug}/assignments/${ctx.value.aid}/submissions/${ctx.value.username}/comments`,
      { method: 'POST', body: { text: text.value } },
    )
    text.value = ''
    await load()
    // свой комментарий не должен зажигать индикатор непрочитанного
    if (ctx.value) markChatSeen(ctx.value.slug, ctx.value.aid)
  } catch (e) {
    blockFor(retryAfterSecs(e))
    error.value = errText(e, 'Не удалось отправить')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BaseModal
    v-if="open"
    :title="title"
    size="xl"
    fullscreen
    @close="closeChat"
  >
    <div class="flex h-full min-h-0 flex-col">
      <div ref="listEl" class="chat-list">
        <p v-if="!comments.length" class="muted">Комментариев пока нет — начните обсуждение.</p>
        <div
          v-for="c in comments"
          :key="c.id"
          class="card mb-2 px-3 py-2-5"
        >
          <p class="muted text-xs mb-1">
            {{ c.author }} · {{ new Date(c.createdAt).toLocaleString('ru') }}
          </p>
          <MdBody :html="c.html" class="text-md" />
        </div>
      </div>

      <div class="row gap-2 items-end mt-2-5">
        <textarea
          v-model="text"
          rows="2"
          placeholder="Вопрос или комментарий (markdown)…"
          class="flex-1"
        />
        <button class="primary" :disabled="busy || !text.trim() || cooldownSecs > 0" @click="send">
          {{ busy ? '…' : 'Отправить' }}
        </button>
      </div>
      <p v-if="cooldownSecs > 0" class="muted text-xs mt-2">
        Следующее сообщение можно отправить через {{ cooldownText }}
      </p>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </BaseModal>
</template>
