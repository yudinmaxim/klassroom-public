<script setup lang="ts">
/**
 * Панель заданий курса — по модели GroupsToc/TopicsToc:
 * плавающая панель слева от контента на широких экранах, кнопка на узких.
 * Показывается на странице просмотра задания (/assignments/<id>).
 */
const props = defineProps<{
  courseSlug: string
  activeId?: string
}>()

interface AssignmentItem { id: string, title: string }

const { data } = useLazyFetch<{ assignments: AssignmentItem[] }>(
  `/api/courses/${props.courseSlug}/assignments`,
)
const assignments = computed(() => data.value?.assignments ?? [])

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
    Задания
    <Icon :name="tocOpen ? 'lucide:chevron-up' : 'lucide:chevron-down'" />
  </button>
  <div v-if="tocOpen" class="toc-backdrop" @click="tocOpen = false" />
  <aside class="toc-panel" :class="{ open: tocOpen }" aria-label="Задания курса">
    <div class="toc-head">Задания</div>
    <nav class="toc-list">
      <NuxtLink
        v-for="a in assignments"
        :key="a.id"
        :to="`/courses/${courseSlug}/assignments/${a.id}`"
        class="toc-item"
        :class="{ active: a.id === activeId }"
        @mouseenter="onItemHover"
        @click="tocOpen = false"
      >
        {{ a.title }}
      </NuxtLink>
    </nav>
    <p v-if="!assignments.length" class="muted toc-empty">Заданий пока нет.</p>
  </aside>
</template>
