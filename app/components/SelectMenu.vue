<script setup lang="ts">
/**
 * Селект на своём дропдауне (AppDropdown): триггер с текущим значением
 * и список опций. Нужен там, где нативный <select> рисует системный
 * список невидимым (внутри модалок/шитов).
 */
const props = withDefaults(defineProps<{
  options: Array<{ value: string, label: string }>
  /** aria-label триггера. */
  label?: string
  placeholder?: string
}>(), { label: 'Выбор', placeholder: undefined })

const model = defineModel<string>({ default: '' })
const current = computed(() =>
  props.options.find(o => o.value === model.value)?.label
  ?? props.placeholder
  ?? props.options[0]?.label
  ?? '',
)
</script>

<template>
  <AppDropdown class="is-block">
    <template #trigger>
      <button type="button" class="w-full flex items-center justify-between gap-2 text-left" :aria-label="label">
        <span class="truncate">{{ current }}</span>
        <Icon name="lucide:chevron-down" class="w-3-5 h-3-5 text-muted shrink-0" />
      </button>
    </template>
    <template #menu="{ close }">
      <button
        v-for="o in options"
        :key="o.value"
        :class="{ 'font-semibold text-accent': o.value === model }"
        @click="model = o.value; close()"
      >{{ o.label }}</button>
    </template>
  </AppDropdown>
</template>
