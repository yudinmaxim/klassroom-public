<script setup lang="ts">
import { PUBLIC_GROUP } from '#shared/types'
import { useCourseGroups } from '~/composables/useCourseGroups'

/**
 * Выбор групп видимости контента тег-боксом. v-model — string[] id групп.
 * 'public' взаимоисключающая: контент либо публичный, либо для
 * конкретных групп, либо «без группы» (пустой массив — ученикам скрыт).
 *
 * Выбранные группы — чипы с ×, добавление остальных — из выпадашки
 * «+ группа». Компактно на мобильном: чипы переносятся, вместо
 * длинного ряда чекбоксов.
 */
const props = defineProps<{ slug: string }>()
const model = defineModel<string[]>({ default: () => [PUBLIC_GROUP] })

const { groups, groupTitle } = useCourseGroups(computed(() => props.slug))

const selected = computed(() => model.value ?? [])
const available = computed(() => {
  const cur = new Set(selected.value)
  return [
    { id: PUBLIC_GROUP, title: groupTitle(PUBLIC_GROUP) },
    ...(groups.value ?? []),
  ].filter(g => !cur.has(g.id))
})

function toggle(id: string) {
  const cur = new Set(selected.value)
  if (id === PUBLIC_GROUP) {
    // публичная отменяет групповые и наоборот
    model.value = cur.has(PUBLIC_GROUP) ? [] : [PUBLIC_GROUP]
  } else {
    cur.delete(PUBLIC_GROUP)
    if (cur.has(id)) cur.delete(id)
    else cur.add(id)
    model.value = [...cur]
  }
  closeMenu()
}

// выпадашка добавления закрывается кликом вне её
const rootEl = ref<HTMLElement | null>(null)
function closeMenu() {
  rootEl.value?.querySelector('details[open]')?.removeAttribute('open')
}
function onDocClick(e: MouseEvent) {
  const d = rootEl.value?.querySelector('details[open]')
  if (d && !d.contains(e.target as Node)) closeMenu()
}
onMounted(() => document.addEventListener('click', onDocClick))
onBeforeUnmount(() => document.removeEventListener('click', onDocClick))
</script>

<template>
  <div ref="rootEl">
    <span class="muted">Группы</span>
    <div class="mt-1 min-h-10 flex flex-wrap items-center gap-1-5 px-2 py-1-5 border border-line rounded-field bg-card">
      <!-- добавление — первым, выбранные группы идут ниже/после -->
      <details v-if="available.length" class="relative">
        <summary class="inline-flex items-center px-2-5 py-1 text-xs border border-dashed border-line rounded-pill list-none cursor-pointer select-none text-muted hover:border-accent hover:text-accent [&::-webkit-details-marker]:hidden">
          + группа
        </summary>
        <!-- вверх: контрол обычно стоит внизу формы/композера и не должен уходить за экран -->
        <div class="absolute z-5 bottom-full left-0 mb-1 min-w-[180px] max-w-[280px] flex flex-col p-1-5 bg-card border border-line rounded-control shadow-[0_4px_14px_rgba(35,42,53,0.12)]">
          <button
            v-for="g in available"
            :key="g.id"
            type="button"
            class="text-left px-2 py-1-5 text-sm rounded-control bg-transparent border-0 text-ink hover:bg-bg-soft"
            @click="toggle(g.id)"
          >{{ g.title }}</button>
        </div>
      </details>
      <span
        v-for="id in selected"
        :key="id"
        class="chip chip-accent rounded-control inline-flex items-center gap-1 max-w-full"
      >
        <span class="truncate">{{ groupTitle(id) }}</span>
        <button
          type="button"
          class="flex-none w-4 h-4 grid place-items-center p-0 border-0 bg-transparent text-inherit cursor-pointer leading-none"
          :aria-label="`Убрать группу ${groupTitle(id)}`"
          @click="toggle(id)"
        >×</button>
      </span>
      <span v-if="!selected.length" class="muted text-xs">
        без группы — ученикам не видно
      </span>
    </div>
  </div>
</template>
