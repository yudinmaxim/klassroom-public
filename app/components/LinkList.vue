<script setup lang="ts">
import type { ExternalLink, LinkStat } from '#shared/types'

/**
 * Блок «Ссылки»: внешние источники темы/задания.
 * Ссылки ведут через /api/.../go — клик записывается, потом 302 на сайт.
 * showStats + entity — статистика переходов для проверяющего.
 */
const props = withDefaults(defineProps<{
  links: ExternalLink[]
  /** slug курса для go-эндпоинта */
  course: string
  /** entity-ключ ('topic:<id>' | 'assign:<id>') для трекинга */
  entity?: string
  /** Показывать статистику переходов (загружается для проверяющих). */
  showStats?: boolean
}>(), { entity: undefined, showStats: false })

const goUrl = (url: string) =>
  `/api/courses/${props.course}/go?to=${encodeURIComponent(url)}&e=${encodeURIComponent(props.entity ?? '')}`

const domain = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}

// статистика переходов — только когда просят (учитель); 403 → пусто
const stats = ref<LinkStat[]>([])
watchEffect(async () => {
  if (!props.showStats || !props.entity) { stats.value = []; return }
  try {
    const r = await $fetch<{ stats: LinkStat[] }>(
      `/api/courses/${props.course}/link-stats?e=${encodeURIComponent(props.entity)}`,
    )
    stats.value = r.stats
  } catch {
    stats.value = []
  }
})
const statByUrl = computed(() => {
  const map = new Map<string, LinkStat>()
  for (const s of stats.value) map.set(s.url, s)
  return map
})
const statOf = (url: string) => statByUrl.value.get(url)
const statNames = (s?: LinkStat) =>
  s ? s.users.map(u => `${u.pseudonym}${u.count > 1 ? ` ×${u.count}` : ''}`).join(', ') : ''

/** Тултип с полным названием — только когда текст реально обрезан ellipsis. */
function titleTip(e: MouseEvent, full: string) {
  const el = e.currentTarget as HTMLElement
  el.title = el.scrollWidth > el.clientWidth ? full : ''
}
</script>

<template>
  <div v-if="links.length" class="flex flex-col gap-1-5 mt-4">
    <a
      v-for="l in links"
      :key="l.url"
      class="inline-flex items-center gap-2 px-3 py-2 border border-line rounded-control bg-card text-ink no-underline text-md max-w-[480px] hover:border-accent"
      :href="goUrl(l.url)"
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon name="lucide:external-link" class="w-[15px] h-[15px] flex-none text-accent" />
      <span class="font-medium truncate min-w-0" @mouseenter="titleTip($event, l.title)">{{ l.title }}</span>
      <span class="text-muted text-xs flex-none">{{ domain(l.url) }}</span>
      <template v-if="showStats && statOf(l.url)?.users.length">
        <span class="text-muted text-xs flex-none">· {{ statOf(l.url)!.users.length }}</span>
        <span class="tip">
          <span class="flex-none w-4 h-4 rounded-full border border-line text-muted text-xs inline-grid place-items-center cursor-default">i</span>
          <span class="tip-body wrap-anywhere">{{ statNames(statOf(l.url)) }}</span>
        </span>
      </template>
    </a>
  </div>
</template>
