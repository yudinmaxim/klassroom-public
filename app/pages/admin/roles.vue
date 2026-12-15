<script setup lang="ts">
import type { RoleDef, RoleScope } from '#shared/types'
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
      <button class="icon-btn" aria-label="Создать роль" @click="roleModal.open('new')">
        <Icon name="lucide:plus" />
      </button>
    </template>

    <p class="muted">
      Роли teacher/student системные: их наборы прав
      можно менять, сами роли удалить нельзя. Роль admin — неизменяемая.
    </p>

    <div class="card">
      <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Название</th>
            <th>Код</th>
            <th>Область</th>
            <th>Прав</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in roles" :key="r.name">
            <td><strong>{{ r.title }}</strong> <span v-if="r.builtin" class="muted">· системная</span></td>
            <td class="muted">{{ r.name }}</td>
            <td class="muted">{{ SCOPE_TITLES[r.scope] }}</td>
            <td>{{ r.name === 'admin' ? 'все' : r.permissions.length }}</td>
            <td v-if="r.name !== 'admin'" class="row-actions">
              <IconBtn icon="lucide:pencil" label="Редактировать" @click="roleModal.open(r.name)" />
              <IconBtn
                icon="lucide:trash-2"
                :label="r.builtin ? 'Сбросить к системной' : 'Удалить'"
                danger
                :disabled="busy"
                @click="resetRole(r)"
              />
            </td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>

    <RolePanel
      v-if="panelRole !== undefined"
      :role="panelRole"
      @close="roleModal.close"
      @saved="onSaved"
    />
  </PageShell>
</template>
