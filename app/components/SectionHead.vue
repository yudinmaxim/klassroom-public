<script setup lang="ts">
/**
 * Заголовок секции/карточки: название (и необязательный подзаголовок #sub)
 * слева, действия (#actions) справа на одной линии, прижаты к верху.
 * stack — две строки: название, под ним действия (фильтры) слева.
 */
defineProps<{ stack?: boolean }>()
</script>

<template>
  <div class="section-head" :class="{ 'is-stacked': stack }">
    <div class="section-head-text">
      <h2 class="section-title"><slot /></h2>
      <p v-if="$slots.sub" class="section-sub">
        <slot name="sub" />
      </p>
    </div>
    <div v-if="$slots.actions" class="section-actions">
      <slot name="actions" />
    </div>
  </div>
</template>
