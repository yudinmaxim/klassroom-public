<script setup lang="ts" generic="V extends string | number">
/**
 * Селект на своём дропдауне (AppDropdown): триггер с текущим значением
 * и список опций. Нужен там, где нативный <select> рисует системный
 * список невидимым (внутри модалок/шитов).
 */
const props = withDefaults(defineProps<{
  options: Array<{ value: V, label: string }>
  /** aria-label триггера. */
  label?: string
  placeholder?: string
  disabled?: boolean
}>(), { label: 'Выбор', placeholder: undefined, disabled: false })

const model = defineModel<V>({ required: true })
// change — как у нативного select: для побочных эффектов при выборе
const emit = defineEmits<{ change: [value: V] }>()
const current = computed(() =>
  props.options.find(o => o.value === model.value)?.label
  ?? props.placeholder
  ?? String(props.options[0]?.label ?? ''),
)
function choose(v: V) {
  model.value = v
  emit('change', v)
}
</script>

<template>
  <AppDropdown class="is-block">
    <template #trigger>
      <button
        type="button"
        class="w-full min-w-0 h-10 flex items-center justify-between gap-2 text-left overflow-hidden"
        :aria-label="label"
        :disabled="disabled"
      >
        <span class="truncate min-w-0">{{ current }}</span>
        <Icon name="lucide:chevron-down" class="w-3-5 h-3-5 text-muted shrink-0" />
      </button>
    </template>
    <template #menu="{ close }">
      <button
        v-for="o in options"
        :key="o.value"
        :class="{ 'font-semibold text-accent': o.value === model }"
        @click="choose(o.value); close()"
      >{{ o.label }}</button>
    </template>
  </AppDropdown>
</template>
