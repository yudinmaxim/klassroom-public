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
 * swipeClose — свайп влево по модалке закрывает её (для иммерсивных
 * просмотрщиков; срабатывает только на touch-устройствах).
 */
const props = withDefaults(defineProps<{
  title: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  fullscreen?: boolean
  sheet?: boolean
  centered?: boolean
  swipeClose?: boolean
}>(), {
  size: undefined,
  fullscreen: false,
  sheet: false,
  centered: false,
  swipeClose: false,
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

// Свайп влево закрывает модалку. Порог по X с доминированием над Y,
// чтобы вертикальный скролл контента не закрывал её случайно.
let touchX = 0
let touchY = 0
function onTouchStart(e: TouchEvent) {
  touchX = e.touches[0]!.clientX
  touchY = e.touches[0]!.clientY
}
function onTouchEnd(e: TouchEvent) {
  if (!props.swipeClose) return
  const t = e.changedTouches[0]!
  const dx = t.clientX - touchX
  const dy = t.clientY - touchY
  if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) emit('close')
}
</script>

<template>
  <div
    class="modal-backdrop"
    @click.self="emit('close')"
    @touchstart="onTouchStart"
    @touchend="onTouchEnd"
  >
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
