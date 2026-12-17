<script setup lang="ts">
/**
 * Боковая панель справа: затемнение, выезд, заголовок с крестиком.
 * Закрывается по клику на фон и Esc (обработчик на странице).
 * #foot — кнопки действий, прижаты к низу панели (тело скроллится отдельно).
 */
defineProps<{ title: string; label?: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <div class="side-backdrop" @click.self="emit('close')">
    <aside
      class="side-panel"
      role="dialog"
      aria-modal="true"
      :aria-label="label ?? title"
    >
      <div class="modal-head">
        <h2>{{ title }}</h2>
        <button class="icon-btn" aria-label="Закрыть" @click="emit('close')">
          <Icon name="lucide:x" />
        </button>
      </div>
      <div class="side-body">
        <slot />
      </div>
      <div v-if="$slots.foot" class="modal-foot">
        <slot name="foot" />
      </div>
    </aside>
  </div>
</template>
