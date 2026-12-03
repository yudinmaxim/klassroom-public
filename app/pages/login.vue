<script setup lang="ts">
import { errText } from '#shared/errors'

const { data: setupInfo } = await useFetch('/api/setup')
const setupAvailable = computed(() => setupInfo.value?.available ?? false)
const isDemo = useRuntimeConfig().public.demo === true

useBreadcrumbs().value = []

const form = reactive({ username: '', password: '' })
const error = ref('')
const busy = ref(false)

async function submit() {
  error.value = ''
  busy.value = true
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: form })
    await refreshNuxtData('me')
    await navigateTo('/')
  } catch (e) {
    error.value = errText(e, 'Не удалось войти')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="auth-block">
    <img src="/login-logo.jpeg" alt="Классная комната" class="auth-logo">
    <div class="card">
      <h1 style="text-align: center;">Вход</h1>
      <form class="form" @submit.prevent="submit">
        <label>
          Логин
          <input v-model="form.username" autocomplete="username" required>
        </label>
        <label>
          Пароль
          <input v-model="form.password" type="password" autocomplete="current-password" required>
        </label>
        <p v-if="error" class="error">{{ error }}</p>
        <button class="primary" :disabled="busy">Войти</button>
      </form>
      <p v-if="setupAvailable" class="muted" style="margin-top: var(--space-4);">
        Первый запуск?
        <NuxtLink to="/setup">Создайте администратора →</NuxtLink>
      </p>
      <div v-if="isDemo" class="demo-hint">
        <p class="muted" style="margin: 0 0 var(--space-1);">Тестовый доступ — пароль любой:</p>
        <p class="demo-logins">
          demo-admin · demo-teacher · demo-colleague · demo-student · demo-student2
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.demo-hint {
  margin-top: var(--space-4);
  padding: var(--space-2-5) var(--space-3);
  border: 1px dashed var(--line);
  border-radius: var(--radius-control);
  font-size: var(--text-sm);
}
.demo-logins {
  margin: 0;
  font-family: ui-monospace, monospace;
  font-size: var(--text-xs);
  color: var(--ink);
  word-break: break-all;
}
</style>
