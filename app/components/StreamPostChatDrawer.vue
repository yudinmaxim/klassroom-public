<script setup lang="ts">
import type { StreamComment } from '#shared/types'
import { errText } from '#shared/errors'
import { onNotification } from '~/composables/useNotifications'
import { useStreamChat } from '~/composables/useStreamChat'

/**
 * Боковая панель-чата по треду поста ленты. Монтируется в app.vue — живёт
 * при навигации; закрывается явным × или кликом вне панели.
 */
const { open, ctx, closeThread, openThread, chatRoute } = useStreamChat()

const title = computed(() =>
  `Обсуждение поста${ctx.value?.label ? ` — ${ctx.value.label}` : ''}`,
)

// ?chat=s.<slug>.<pid> — deep-link и «Назад» открывают/закрывают тред.
// Если тред уже открыт этим UI (label сохранён в ctx) — не переоткрываем.
watch(chatRoute.routeValue, (v) => {
  if (v?.startsWith('s.')) {
    const parts = v.split('.')
    const slug = parts[1]
    const pid = parts.slice(2).join('.')
    if (slug && pid && (!ctx.value || `${ctx.value.slug}/${ctx.value.pid}` !== `${slug}/${pid}`)) {
      openThread({ slug, pid })
    }
  } else {
    closeThread()
  }
}, { immediate: true })

// Esc закрывает модалку
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) void chatRoute.close()
}
onMounted(() => document.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

const comments = ref<StreamComment[]>([])
const text = ref('')
const busy = ref(false)
const error = ref('')
const listEl = ref<HTMLElement | null>(null)

async function load() {
  if (!ctx.value) return
  try {
    comments.value = await $fetch<StreamComment[]>(
      `/api/courses/${ctx.value.slug}/stream/${ctx.value.pid}/comments`,
    )
    await nextTick()
    listEl.value?.scrollTo({ top: listEl.value.scrollHeight })
  } catch { comments.value = [] }
}

// перезагрузка при смене контекста и live-событиях по этому треду
watch(() => ctx.value && `${ctx.value.slug}/${ctx.value.pid}`, () => {
  text.value = ''
  error.value = ''
  void load()
})
onNotification((n) => {
  if (!ctx.value || n.type !== 'stream.comment.created') return
  if (n.course === ctx.value.slug && n.url?.includes(`p=${ctx.value.pid}`)) {
    void load()
  }
})

async function send() {
  if (!ctx.value || !text.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await $fetch(
      `/api/courses/${ctx.value.slug}/stream/${ctx.value.pid}/comments`,
      { method: 'POST', body: { text: text.value } },
    )
    text.value = ''
    await load()
  } catch (e) {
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
    @close="chatRoute.close"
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
        <button class="primary" :disabled="busy || !text.trim()" @click="send">
          {{ busy ? '…' : 'Отправить' }}
        </button>
      </div>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </BaseModal>
</template>
