<script setup lang="ts">
import { errText } from '#shared/errors'

const route = useRoute()
// Вложенная страница /login/qr (вход по QR) рендерится через <NuxtPage/>
const isChildPage = computed(() => route.name !== 'login')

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
  <NuxtPage v-if="isChildPage" />
  <div v-else class="auth-block">
    <img src="/login-logo.jpeg" alt="Классная комната" class="auth-logo">
    <div class="card">
      <h1 class="text-center">Вход</h1>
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
      <p v-if="setupAvailable" class="muted mt-4">
        Первый запуск?
        <NuxtLink to="/setup">Создайте администратора →</NuxtLink>
      </p>
      <div v-if="isDemo" class="mt-4 px-3 py-2-5 border border-dashed border-line rounded-control text-sm">
        <p class="muted mb-1">Тестовый доступ — пароль любой:</p>
        <p class="m-0 font-mono text-xs text-ink break-all">
          demo-admin · demo-teacher · demo-colleague · demo-student · demo-student2
        </p>
      </div>
    </div>
  </div>
</template>
