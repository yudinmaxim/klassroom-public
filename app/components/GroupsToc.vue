<script setup lang="ts">
/**
 * Оглавление групп курса — по модели TopicsToc: плавающая панель
 * слева от контента на широких экранах, кнопка на узких.
 */
const props = defineProps<{
  courseSlug: string
  activeGid?: string
}>()

interface GroupItem { id: string, title: string }

const { data } = useLazyFetch<GroupItem[]>(
  `/api/courses/${props.courseSlug}/groups`,
)
const groups = computed(() => data.value ?? [])

const tocOpen = ref(false)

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
    Группы
    <Icon :name="tocOpen ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
  </button>
  <div v-if="tocOpen" class="toc-backdrop" @click="tocOpen = false" />
  <aside class="toc-panel" :class="{ open: tocOpen }" aria-label="Группы курса">
    <div class="toc-head">Группы</div>
    <nav class="toc-list">
      <NuxtLink
        v-for="g in groups"
        :key="g.id"
        :to="`/courses/${courseSlug}/groups/${g.id}`"
        class="toc-item"
        :class="{ active: g.id === activeGid }"
        @mouseenter="onItemHover"
      >
        {{ g.title }}
      </NuxtLink>
    </nav>
    <p v-if="!groups.length" class="muted toc-empty">Групп пока нет.</p>
  </aside>
</template>
