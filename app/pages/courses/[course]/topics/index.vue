<script setup lang="ts">
import { errText } from '#shared/errors'
import type { TableColumn } from '~/utils/table'
import { useCourseContext } from '~/composables/useCourseContext'
import { onNotification } from '~/composables/useNotifications'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const canMaterials = computed(() => coursePageData.value?.canMaterials ?? false)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Темы' }]
    : [{ label: 'Курсы', to: '/' }]
})

interface MaterialRow { id: string, slug: string, title: string, type: string, updatedAt: string, groups?: string[] }
const materials = ref<MaterialRow[]>([])
const materialsError = ref('')

async function loadMaterials() {
  materialsError.value = ''
  try {
    const res = await $fetch<{ materials: MaterialRow[] }>(
      `/api/courses/${course.value?.slug}/topics`,
    )
    materials.value = res.materials
  } catch (e) {
    materialsError.value = errText(e, 'Не удалось загрузить материалы')
  }
}
onMounted(() => { if (course.value) void loadMaterials() })

// live-обновление списка тем по SSE-событиям
onMounted(() => onNotification((n) => {
  if (n.course === course.value?.slug && n.type.startsWith('material.')) {
    void loadMaterials()
  }
}))

const materialUrl = (m: MaterialRow) => `/courses/${course.value?.slug}/topics/${m.id}`
function openMaterial(m: MaterialRow) { void navigateTo(materialUrl(m)) }

const columns = computed<TableColumn[]>(() => [
  { key: 'title', label: 'Тема', primary: true },
  { key: 'groups', label: 'Группы' },
  { key: 'type', label: 'Тип', muted: true },
  ...(canMaterials.value ? [{ key: 'actions', label: '', footer: true }] : []),
])
function editMaterial(m: MaterialRow) { void navigateTo(`${materialUrl(m)}/edit`) }

const deleteTarget = ref<MaterialRow | null>(null)

async function confirmDeleteMaterial() {
  const m = deleteTarget.value
  deleteTarget.value = null
  if (!m) return
  materialsError.value = ''
  try {
    await $fetch(materialUrl(m), { method: 'DELETE' })
    await loadMaterials()
  } catch (e) {
    materialsError.value = errText(e, 'Не удалось удалить материал')
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <div class="card">
      <SectionHead>
        Темы
        <template v-if="canMaterials" #actions>
          <IconBtn
            icon="lucide:plus"
            label="Добавить тему"
            @click="navigateTo(`/courses/${course?.slug}/topics/new`)"
          />
        </template>
      </SectionHead>

      <p v-if="materialsError" class="error">{{ materialsError }}</p>
      <DataTable
        :rows="materials"
        :columns="columns"
        row-key="id"
        clickable
        responsive
        empty-text="Нет тем для отображения."
        @row-click="openMaterial"
      >
        <template #cell-title="{ row }">
          <strong>{{ row.title }}</strong>
        </template>
        <template #cell-groups="{ row }">
          <GroupChips :slug="course?.slug ?? ''" :groups="row.groups" fallback="—" />
        </template>
        <template #cell-type="{ row }">
          {{ row.type === 'doc' ? 'конспект' : row.type }}
        </template>
        <template #cell-actions="{ row }">
          <IconBtn icon="lucide:pencil" label="Редактировать" @click.stop="editMaterial(row)" />
          <IconBtn icon="lucide:trash-2" label="Удалить" danger @click.stop="deleteTarget = row" />
        </template>
      </DataTable>
    </div>

    <ConfirmModal
      v-if="deleteTarget"
      title="Удалить тему?"
      :message="`«${deleteTarget.title}» будет удалена вместе со всеми вложениями. Восстановить можно только из git-журнала.`"
      confirm-label="Удалить"
      danger
      @confirm="confirmDeleteMaterial"
      @cancel="deleteTarget = null"
    />
  </div>
  </div>
</template>
