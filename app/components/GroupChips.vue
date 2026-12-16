<script setup lang="ts">
import { PUBLIC_GROUP } from '#shared/types'
import { useCourseGroups } from '~/composables/useCourseGroups'

/**
 * Чипы групп контента. 'public' не отображается (это «все»).
 * «Без группы» — когда нет 'public' и ни один id не указывает
 * на существующую группу (пустой список или все группы удалены).
 */
const props = withDefaults(defineProps<{
  slug: string
  groups: string[] | undefined
  /** Что показать, если отображать нечего (например, «—» в таблице). */
  fallback?: string
}>(), { fallback: undefined })
const { groups: allGroups, groupTitle } = useCourseGroups(computed(() => props.slug))

const known = computed(() => new Set((allGroups.value ?? []).map(g => g.id)))
const realChips = computed(() =>
  (props.groups ?? []).filter(id =>
    id !== PUBLIC_GROUP && (known.value.has(id) || !allGroups.value),
  ),
)
const groupless = computed(() => {
  const g = props.groups ?? []
  if (g.includes(PUBLIC_GROUP)) return false
  // список ещё не загружен — не показываем бейдж преждевременно
  if (!allGroups.value) return false
  return !g.some(id => known.value.has(id))
})
</script>

<template>
  <span v-if="groupless" class="chip chip-muted mr-1">Без группы</span>
  <span
    v-for="id in realChips"
    :key="id"
    class="chip chip-accent mr-1"
  >{{ groupTitle(id) }}</span>
  <span v-if="fallback && !groupless && !realChips.length" class="muted">{{ fallback }}</span>
</template>
