<script setup lang="ts">
/**
 * Дропдаун: #trigger — кнопка, #menu — пункты (получают close). Закрытие по клику вне.
 *
 * Меню позиционируется `fixed` от триггера: внутри `.table-scroll`
 * (overflow: auto) absolute-меню обрезается и у последних строк становится
 * невидимым. При прокрутке/ресайзе меню закрывается, чтобы не оторваться
 * от кнопки.
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const open = ref(false)
const triggerEl = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})

const MARGIN = 8
const GAP = 6

async function toggle() {
  if (open.value) {
    open.value = false
    return
  }
  const r = triggerEl.value?.getBoundingClientRect()
  if (r) {
    menuStyle.value = {
      position: 'fixed',
      top: `${r.bottom + GAP}px`,
      right: `${Math.max(MARGIN, window.innerWidth - r.right)}px`,
      left: 'auto',
    }
  }
  open.value = true
  await nextTick()
  const rect = triggerEl.value?.getBoundingClientRect()
  const menu = menuEl.value
  if (!rect || !menu) return
  const mw = menu.offsetWidth
  const mh = menu.offsetHeight
  // не даём уехать за края экрана и переворачиваем вверх, если снизу не влезает
  const left = Math.max(MARGIN, Math.min(rect.right - mw, window.innerWidth - mw - MARGIN))
  let top = rect.bottom + GAP
  if (top + mh > window.innerHeight - MARGIN) top = rect.top - mh - GAP
  menuStyle.value = {
    position: 'fixed',
    top: `${Math.max(MARGIN, top)}px`,
    left: `${left}px`,
    right: 'auto',
  }
}

function close() {
  open.value = false
}

function onViewportChange() {
  open.value = false
}
watch(open, (v) => {
  if (v) {
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true })
    window.addEventListener('resize', onViewportChange)
  } else {
    window.removeEventListener('scroll', onViewportChange, { capture: true })
    window.removeEventListener('resize', onViewportChange)
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('scroll', onViewportChange, { capture: true })
  window.removeEventListener('resize', onViewportChange)
})
</script>

<template>
  <div class="dropdown">
    <div ref="triggerEl" class="dropdown-trigger" @click="toggle">
      <slot name="trigger" :open="open" />
    </div>
    <template v-if="open">
      <div class="dropdown-backdrop" @click="close" />
      <div ref="menuEl" class="dropdown-menu" role="menu" :style="menuStyle">
        <slot name="menu" :close="close" />
      </div>
    </template>
  </div>
</template>
