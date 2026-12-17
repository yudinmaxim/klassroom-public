<script setup lang="ts">
/**
 * Выбор из списка: на десктопе — нативный select, на мобильном (≤640px) —
 * кнопка + bottom sheet со списком. Для фильтров в шапке страницы.
 */
const props = withDefaults(defineProps<{
  options: Array<{ value: string, label: string }>
  /** aria-label триггера и заголовок шита по умолчанию. */
  label?: string
  title?: string
  /** Классы кнопки-триггера в мобильном виде. */
  buttonClass?: string
}>(), { label: 'Выбор', title: undefined, buttonClass: undefined })

const model = defineModel<string>({ default: '' })
const isMobile = useMediaQuery('(max-width: 640px)')
const open = ref(false)
const current = computed(() =>
  props.options.find(o => o.value === model.value)?.label ?? props.options[0]?.label ?? '',
)
function choose(v: string) {
  model.value = v
  open.value = false
}
</script>

<template>
  <select v-if="!isMobile" v-model="model" :aria-label="label">
    <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
  </select>
  <template v-else>
    <button
      type="button"
      class="flex items-center gap-2"
      :class="buttonClass"
      :aria-label="label"
      @click="open = true"
    >
      {{ current }}
      <Icon name="lucide:chevron-down" class="w-3-5 h-3-5 text-muted ml-auto shrink-0" />
    </button>
    <BaseModal
      v-if="open"
      :title="title ?? label"
      size="sm"
      sheet
      @close="open = false"
    >
      <div class="flex flex-col gap-1-5">
        <button
          v-for="o in options"
          :key="o.value"
          :class="{ primary: o.value === model }"
          @click="choose(o.value)"
        >{{ o.label }}</button>
      </div>
    </BaseModal>
  </template>
</template>
