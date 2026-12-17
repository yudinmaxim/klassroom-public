<script setup lang="ts">
import type { RoleDef, RoleScope } from '#shared/types'
import { PERMISSION_CATALOG, GROUP_TITLES, PERMISSION_GROUPS } from '#shared/permissions-catalog'
import { errText } from '#shared/errors'

/** Боковая панель создания/редактирования роли. */
const props = defineProps<{ role: RoleDef | null }>()
const emit = defineEmits<{ close: [], saved: [] }>()

const isEdit = computed(() => !!props.role)
const name = ref(props.role?.name ?? '')
const title = ref(props.role?.title ?? '')
const scope = ref<RoleScope>(props.role?.scope ?? 'owner')
const permissions = ref(new Set(props.role?.permissions ?? []))
const immutable = computed(() => props.role?.name === 'admin')
const error = ref('')
const busy = ref(false)

function togglePermission(code: string) {
  if (permissions.value.has(code)) permissions.value.delete(code)
  else permissions.value.add(code)
}

async function save() {
  error.value = ''
  busy.value = true
  try {
    const body = { title: title.value, scope: scope.value, permissions: [...permissions.value] }
    if (props.role) {
      await $fetch(`/api/roles/${props.role.name}`, { method: 'PATCH', body })
    } else {
      await $fetch('/api/roles', { method: 'POST', body: { name: name.value, ...body } })
    }
    emit('saved')
  } catch (e) {
    error.value = errText(e, 'Не удалось сохранить роль')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <SidePanel
    :title="isEdit ? `Роль: ${role?.title}` : 'Новая роль'"
    :label="isEdit ? 'Редактирование роли' : 'Новая роль'"
    @close="emit('close')"
  >

      <form id="role-form" class="form" @submit.prevent="save">
        <label>
          Код роли
          <input v-model="name" :disabled="isEdit" placeholder="например assistant" required>
        </label>
        <label>
          Название
          <input v-model="title" placeholder="например Ассистент" required>
        </label>
        <label>
          Область действия курсовых прав
          <SelectMenu
            v-model="scope"
            :options="[
              { value: 'none', label: 'Только платформенные права' },
              { value: 'owner', label: 'Свои курсы (как учитель)' },
              { value: 'member', label: 'Зачисленные курсы (как ученик)' },
            ]"
            label="Область действия курсовых прав"
          />
        </label>

        <fieldset
          v-for="g in PERMISSION_GROUPS"
          :key="g"
          class="border border-line rounded-control p-3"
        >
          <legend class="px-1-5 text-muted text-sm">{{ GROUP_TITLES[g] }}</legend>
          <div v-for="p in PERMISSION_CATALOG.filter(p => p.group === g)" :key="p.code" class="tip my-1">
            <label class="flex gap-2 items-center text-ink text-md">
              <input
                type="checkbox"
                :checked="permissions.has(p.code)"
                :disabled="immutable"
                @change="togglePermission(p.code)"
              >
              <span>{{ p.title }}</span>
              <span class="muted">· {{ p.code }}</span>
            </label>
            <span class="tip-body">{{ p.desc }}</span>
          </div>
        </fieldset>

        <p v-if="immutable" class="muted">Роль admin неизменяемая.</p>
        <p v-if="error" class="error">{{ error }}</p>
      </form>

      <template #foot>
        <button type="button" @click="emit('close')">Отмена</button>
        <button
          type="submit"
          form="role-form"
          class="primary"
          :disabled="busy || immutable || !title.trim() || (!isEdit && !name.trim())"
        >
          {{ busy ? 'Сохранение…' : isEdit ? 'Сохранить' : 'Создать' }}
        </button>
      </template>
  </SidePanel>
</template>
