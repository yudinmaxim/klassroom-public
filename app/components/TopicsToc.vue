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
  <div v-if="tocOpen" class="toc-backdrop" @click="tocOpen = false" />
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
