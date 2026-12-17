<script setup lang="ts">
import type { RoleDef, UserPublic } from '#shared/types'
import { errText } from '#shared/errors'

/** Боковая панель создания/редактирования аккаунта. */
const props = defineProps<{ user: UserPublic | null, roles: RoleDef[] }>()
const emit = defineEmits<{
  close: []
  saved: [generatedPassword?: string]
}>()

const isEdit = computed(() => !!props.user)
const username = ref(props.user?.username ?? '')
const pseudonym = ref(props.user?.pseudonym ?? '')
const role = ref(props.user?.role ?? 'student')
const error = ref('')
const busy = ref(false)

async function save() {
  error.value = ''
  busy.value = true
  try {
    if (props.user) {
      await $fetch(`/api/users/${props.user.username}`, {
        method: 'PATCH',
        body: { pseudonym: pseudonym.value, role: role.value },
      })
      emit('saved')
    } else {
      const res = await $fetch<{ generatedPassword?: string }>('/api/users', {
        method: 'POST',
        body: { username: username.value, pseudonym: pseudonym.value, role: role.value },
      })
      emit('saved', res.generatedPassword)
    }
  } catch (e) {
    error.value = errText(e, isEdit.value ? 'Не удалось сохранить аккаунт' : 'Не удалось создать аккаунт')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <SidePanel
    :title="isEdit ? `Аккаунт: ${user?.username}` : 'Новый аккаунт'"
    :label="isEdit ? 'Редактирование аккаунта' : 'Новый аккаунт'"
    @close="emit('close')"
  >

      <form id="user-form" class="form" @submit.prevent="save">
        <label>
          Логин
          <input
            v-model="username"
            autocomplete="off"
            placeholder="например ezhik-7"
            :disabled="isEdit"
            required
          >
        </label>
        <label>
          Псевдоним
          <input v-model="pseudonym" placeholder="например Ёжик-7" required>
        </label>
        <label>
          Роль
          <SelectMenu
            v-model="role"
            :options="roles.map(r => ({ value: r.name, label: r.title }))"
            label="Роль"
          />
        </label>
        <p v-if="!isEdit" class="muted">
          Пароль сгенерируется автоматически (вид «lisa-luna-42») и будет показан один раз.
        </p>
        <p v-if="error" class="error">{{ error }}</p>
      </form>

      <template #foot>
        <button type="button" @click="emit('close')">Отмена</button>
        <button
          type="submit"
          form="user-form"
          class="primary"
          :disabled="busy || !pseudonym.trim() || (!isEdit && !username.trim())"
        >
          {{ busy ? 'Сохранение…' : isEdit ? 'Сохранить' : 'Создать' }}
        </button>
      </template>
  </SidePanel>
</template>
