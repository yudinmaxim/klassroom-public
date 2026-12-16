<script setup lang="ts" generic="T extends Record<string, unknown>">
import type { TableColumn } from '~/utils/table'

/**
 * Единая таблица списков: всегда <table class="data-table"> на десктопе,
 * а с пропом responsive на мобильном (≤640px) — стопка карточек вместо
 * горизонтального скролла.
 *
 * Колонки описываются один раз (TableColumn): первая/primary становится
 * заголовком карточки, остальные — подписями «label: значение», колонка
 * footer уходит в футер карточки (кнопки). Содержимое ячейки кастомизируется
 * слотом `cell-<key>` (или общим `cell`), шапки — `head-<key>` / `head`.
 * `foot` рисует tfoot таблицы (итоги).
 */
const props = withDefaults(defineProps<{
  rows: T[]
  columns: TableColumn[]
  /** Поле-ключ строки или функция id. */
  rowKey: (keyof T & string) | ((row: T) => string)
  /** Строка целиком кликабельна (кроме кнопок/ссылок/колонки действий). */
  clickable?: boolean
  /**
   * Автоматически перестраивать под мобильный: таблица → карточки
   * (одна строка = одна карточка). Без пропса всегда таблица со скроллом.
   */
  responsive?: boolean
  /** Доп. класс на <table> (структурные правила конкретной таблицы). */
  tableClass?: string
  emptyText?: string
}>(), {
  clickable: false,
  responsive: false,
  tableClass: undefined,
  emptyText: 'Список пуст.',
})

const emit = defineEmits<{ rowClick: [row: T] }>()

function keyOf(row: T): string {
  return typeof props.rowKey === 'function' ? props.rowKey(row) : String(row[props.rowKey])
}

const primaryCol = computed(() =>
  props.columns.find(c => c.primary) ?? props.columns.find(c => !c.footer) ?? props.columns[0],
)
const metaCols = computed(() =>
  props.columns.filter(c =>
    c !== primaryCol.value && !c.footer && !c.mobileOnly && !c.desktopOnly,
  ),
)
const desktopCols = computed(() => props.columns.filter(c => !c.mobileOnly))
const footerCol = computed(() => props.columns.find(c => c.footer))

/** Пустое значение показываем прочерком, а не пустой ячейкой. */
function cellText(v: unknown): unknown {
  return v === null || v === undefined || v === '' ? '—' : v
}

/** Клик по кнопкам/ссылкам/колонке действий не открывает строку. */
function onRowClick(row: T, e: MouseEvent) {
  if (!props.clickable) return
  if (e.target instanceof Element && e.target.closest('button, a, input, select, textarea, label, .row-actions')) return
  emit('rowClick', row)
}
</script>

<template>
  <p v-if="!rows.length" class="muted">
    <slot name="empty">{{ emptyText }}</slot>
  </p>
  <template v-else>
    <!-- Десктоп: таблица; на мобильном скрыта при responsive -->
    <div class="table-scroll" :class="{ 'max-sm:hidden': responsive }">
      <table class="data-table" :class="tableClass">
        <thead>
          <tr>
            <th v-for="c in desktopCols" :key="c.key" :class="c.class">
              <slot :name="`head-${c.key}`" :column="c" :mobile="false">
                <slot name="head" :column="c" :mobile="false">{{ c.label }}</slot>
              </slot>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="keyOf(row)"
            :class="{ 'is-clickable': clickable }"
            :tabindex="clickable ? 0 : undefined"
            @click="onRowClick(row, $event)"
            @keydown.enter.self="clickable && emit('rowClick', row)"
          >
            <td
              v-for="c in desktopCols"
              :key="c.key"
              :class="[c.class, { 'whitespace-nowrap': c.nowrap, 'row-actions': c.footer }, c.muted ? 'muted' : '']"
            >
              <slot :name="`cell-${c.key}`" :row="row" :column="c" :mobile="false">
                <slot name="cell" :row="row" :column="c" :mobile="false">{{ cellText(row[c.key]) }}</slot>
              </slot>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="$slots.foot">
          <tr>
            <slot name="foot" :columns="desktopCols" />
          </tr>
        </tfoot>
      </table>
    </div>

    <!-- Мобильный: карточки, без горизонтального скролла -->
    <div v-if="responsive" class="flex flex-col gap-2 sm:hidden">
      <article
        v-for="row in rows"
        :key="keyOf(row)"
        class="border border-line rounded-field bg-card px-3 py-2-5"
        :class="{ 'cursor-pointer': clickable }"
        @click="onRowClick(row, $event)"
      >
        <div class="font-semibold min-w-0">
          <slot :name="`cell-${primaryCol?.key}`" :row="row" :column="primaryCol" :mobile="true">
            <slot name="cell" :row="row" :column="primaryCol" :mobile="true">{{ primaryCol ? cellText(row[primaryCol.key]) : '' }}</slot>
          </slot>
        </div>
        <!-- общий грид: подписи одной ширины, значения начинаются на одном уровне -->
        <dl v-if="metaCols.length" class="m-0 mt-1-5 grid grid-cols-[max-content_1fr] gap-x-2 gap-y-1 text-sm">
          <template v-for="c in metaCols" :key="c.key">
            <dt class="muted m-0 font-medium" :class="{ 'col-span-2': c.stack }">
              <slot :name="`head-${c.key}`" :column="c" :mobile="true">
                <slot name="head" :column="c" :mobile="true">{{ c.label }}:</slot>
              </slot>
            </dt>
            <dd class="m-0 min-w-0" :class="{ 'col-span-2': c.stack, muted: c.muted }">
              <slot :name="`cell-${c.key}`" :row="row" :column="c" :mobile="true">
                <slot name="cell" :row="row" :column="c" :mobile="true">{{ cellText(row[c.key]) }}</slot>
              </slot>
            </dd>
          </template>
        </dl>
        <div v-if="footerCol" class="row-actions mt-2 flex justify-end gap-1-5">
          <slot :name="`cell-${footerCol.key}`" :row="row" :column="footerCol" :mobile="true" />
        </div>
      </article>
    </div>
  </template>
</template>
