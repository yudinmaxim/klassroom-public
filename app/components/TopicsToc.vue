<script setup lang="ts">
/**
 * Оглавление тем курса: на широких экранах — липкая панель слева
 * от колонки контента (.course-page.toc-split), на узких — кнопка.
 */
const props = defineProps<{
  courseSlug: string
  activeId?: string
}>()

interface TocMaterial { id: string, slug: string, title: string }

// lazy: не блокируем рендер страницы (await useFetch суспендил бы весь layout)
const { data } = useLazyFetch<{ materials: TocMaterial[] }>(
  `/api/courses/${props.courseSlug}/topics`,
)
const materials = computed(() => data.value?.materials ?? [])

const tocOpen = ref(false)

// заголовки открытой темы — подзаголовки под её пунктом в списке
const topicToc = useTopicToc()

// Тултип с полным названием — только когда строка обрезана ellipsis'ом
function onItemHover(e: MouseEvent) {
  const el = e.currentTarget as HTMLElement
  if (el.scrollWidth > el.clientWidth) el.title = el.textContent?.trim() ?? ''
  else el.removeAttribute('title')
}
</script>

<template>
  <button
    class="toc-toggle"
    :aria-expanded="tocOpen"
    @click="tocOpen = !tocOpen"
  >
    <Icon name="lucide:list" />
    Оглавление
    <Icon :name="tocOpen ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
  </button>
  <aside class="toc-panel" :class="{ open: tocOpen }" aria-label="Оглавление тем">
    <div class="toc-head">Оглавление</div>
    <nav v-if="materials.length" class="toc-list">
      <template v-for="m in materials" :key="m.id">
        <NuxtLink
          :to="`/courses/${courseSlug}/topics/${m.id}`"
          class="toc-item"
          :class="{ active: m.id === activeId }"
          @mouseenter="onItemHover"
          @click="tocOpen = false"
        >
          {{ m.title }}
        </NuxtLink>
        <template v-if="m.id === topicToc.id">
          <a
            v-for="t in topicToc.toc"
            :key="t.id"
            class="toc-sub"
            :class="`lvl-${t.level}`"
            :href="`#${t.id}`"
            @mouseenter="onItemHover"
            @click="tocOpen = false"
          >
            {{ t.text }}
          </a>
        </template>
      </template>
    </nav>
    <p v-else class="muted toc-empty">Тем пока нет.</p>
  </aside>
</template>

<style scoped>
.toc-toggle {
  display: none;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2-5);
}
.toc-toggle svg { width: 15px; height: 15px; }

.toc-panel {
  /* плавающая панель зафиксирована во вьюпорте: не уезжает при прокрутке;
     left = сайдбар 200px + паддинг .container 32px, top — под топбаром */
  position: fixed;
  left: 232px;
  top: 88px;
  width: 236px;
  max-height: calc(100vh - 112px);
  display: flex;
  flex-direction: column;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  padding: var(--space-3) var(--space-2-5);
  box-shadow: 0 1px 3px rgba(35, 42, 53, 0.05);
  overflow: hidden;
  min-width: 0;
  z-index: 20;
}
.toc-head {
  font-size: var(--text-xs);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
  padding: var(--space-0-5) var(--space-2) var(--space-2);
}
.toc-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-px);
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.toc-item {
  display: block;
  padding: var(--space-2) var(--space-2-5);
  border-radius: var(--radius-control);
  color: var(--ink);
  font-size: var(--text-md);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toc-item:hover { background: var(--bg-soft); color: var(--accent); }
.toc-item.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}
.toc-sub {
  display: block;
  padding: var(--space-1-5) var(--space-2-5) var(--space-1-5) var(--space-6);
  border-radius: var(--radius-control);
  color: var(--muted);
  font-size: var(--text-sm);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.toc-sub:hover { background: var(--bg-soft); color: var(--accent); }
.toc-sub.lvl-3 { padding-left: var(--space-8); }
.toc-empty { padding: var(--space-1) var(--space-2); margin: 0; font-size: var(--text-sm); }

@media (max-width: 1100px) {
  .toc-toggle { display: inline-flex; }
  .toc-panel {
    position: static;
    display: none;
    width: auto;
    top: auto;
    bottom: auto;
    left: auto;
    max-height: none;
    margin-bottom: var(--space-3);
  }
  .toc-panel.open { display: block; }
}
</style>
