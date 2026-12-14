<script setup lang="ts">
/**
 * Базовая модалка: затемнение + карточка по центру.
 * #default — содержимое, #foot — кнопки действий (в .modal-foot).
 * Закрытие: клик по фону, кнопка-крестик, emit('close').
 *
 * size — семантическая ширина (sm/md/lg/xl). fullscreen — иммерсивная модалка:
 * на десктопе широкая и высокая, на мобильном — полный экран (см. main.css).
 * sheet — на мобильном BottomSheet у нижнего края вместо полного экрана
 * (для коротких подтверждений; кнопки футера встают в ряд).
 * centered — на мобильном обычный центрированный диалог (не fullscreen
 * и не sheet): компактная карточка по центру экрана.
 */
const props = withDefaults(defineProps<{
  title: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  fullscreen?: boolean
  sheet?: boolean
  centered?: boolean
}>(), {
  size: undefined,
  fullscreen: false,
  sheet: false,
  centered: false,
})
const emit = defineEmits<{ close: [] }>()

const sizeClass: Record<string, string> = {
  sm: 'modal-sm',
  md: 'modal-md',
  lg: 'modal-lg',
  xl: 'modal-xl',
}

const panelClass = computed(() => [
  props.fullscreen ? 'modal-fs' : '',
  props.sheet ? 'modal-sheet' : '',
  props.centered ? 'modal-center' : '',
  props.size ? sizeClass[props.size] : '',
])

// Блокируем скролл страницы, пока модалка открыта (класс, не inline-style).
// Счётчик поддерживает вложенные модалки.
let locked = false
function lockScroll() {
  if (locked) return
  locked = true
  const n = Number(document.body.dataset.modalLocks || '0') + 1
  document.body.dataset.modalLocks = String(n)
  document.body.classList.add('modal-open')
}
function unlockScroll() {
  if (!locked) return
  locked = false
  const n = Math.max(0, Number(document.body.dataset.modalLocks || '1') - 1)
  document.body.dataset.modalLocks = String(n)
  if (n === 0) document.body.classList.remove('modal-open')
}

onMounted(lockScroll)
onBeforeUnmount(unlockScroll)
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div
      class="modal"
      role="dialog"
      aria-modal="true"
      :aria-label="title"
      :class="panelClass"
    >
      <slot name="head">
        <div class="modal-head">
          <h2>{{ title }}</h2>
          <button class="icon-btn" aria-label="Закрыть" @click="emit('close')">
            <Icon name="lucide:x" />
          </button>
        </div>
      </slot>
      <div class="modal-body">
        <slot />
      </div>
      <div v-if="$slots.foot" class="modal-foot">
        <slot name="foot" />
      </div>
    </div>
  </div>
</template>
