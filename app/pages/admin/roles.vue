<script setup lang="ts">
import type { RoleDef, RoleScope } from '#shared/types'
import type { TableColumn } from '~/utils/table'
import { errText } from '#shared/errors'

const { data, refresh } = await useFetch('/api/roles')
const roles = computed(() => data.value?.roles ?? [])

useBreadcrumbs().value = [{ label: 'Курсы', to: '/' }, { label: 'Роли' }]

const SCOPE_TITLES: Record<RoleScope, string> = {
  owner: 'Свои курсы (как учитель)',
  member: 'Зачисленные курсы (как ученик)',
  none: 'Только платформенные права',
}

// Панель роли живёт в ?role=<name|new>: undefined — закрыта,
// null — создание, объект — редактирование.
const roleModal = useRouteModal('role')
const panelRole = computed<RoleDef | null | undefined>(() => {
  const v = roleModal.routeValue.value
  if (v === null) return undefined
  if (v === 'new') return null
  return roles.value.find(r => r.name === v) ?? undefined
})
const columns: TableColumn[] = [
  { key: 'title', label: 'Название', primary: true },
  { key: 'name', label: 'Код', muted: true },
  { key: 'scope', label: 'Область', muted: true },
  { key: 'permissions', label: 'Прав' },
  { key: 'actions', label: '', footer: true },
]

const error = ref('')
const busy = ref(false)

function onSaved() {
  void roleModal.close()
  void refresh()
}

async function resetRole(role: RoleDef) {
  error.value = ''
  busy.value = true
  try {
    await $fetch(`/api/roles/${role.name}`, { method: 'DELETE' })
    await refresh()
  } catch (e) {
    error.value = errText(e, 'Не удалось удалить роль')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PageShell>
    <template #title>Роли</template>
    <template #actions>
      <IconBtn icon="lucide:plus" label="Создать роль" @click="roleModal.open('new')" />
    </template>

    <p class="muted">
      Роли teacher/student системные: их наборы прав
      можно менять, сами роли удалить нельзя. Роль admin — неизменяемая.
    </p>

    <div class="card">
      <DataTable
        :rows="roles"
        :columns="columns"
        row-key="name"
        responsive
        empty-text="Ролей нет."
      >
        <template #cell-title="{ row }">
          <strong>{{ row.title }}</strong>
          <span v-if="row.builtin" class="muted">· системная</span>
        </template>
        <template #cell-scope="{ row }">{{ SCOPE_TITLES[row.scope] }}</template>
        <template #cell-permissions="{ row }">
          {{ row.name === 'admin' ? 'все' : row.permissions.length }}
        </template>
        <template #cell-actions="{ row }">
          <template v-if="row.name !== 'admin'">
            <IconBtn icon="lucide:pencil" label="Редактировать" @click="roleModal.open(row.name)" />
            <IconBtn
              icon="lucide:trash-2"
              :label="row.builtin ? 'Сбросить к системной' : 'Удалить'"
              danger
              :disabled="busy"
              @click="resetRole(row)"
            />
          </template>
        </template>
      </DataTable>
    </div>

    <RolePanel
      v-if="panelRole !== undefined"
      :role="panelRole"
      @close="roleModal.close"
      @saved="onSaved"
    />
  </PageShell>
</template>
