<script setup lang="ts">
import type { UserPublic } from '#shared/types'
const route = useRoute()
const crumbs = useBreadcrumbs()

const { data } = useFetch('/api/auth/me', { key: 'me' })
const user = computed(() => (data.value?.user as UserPublic | null) ?? null)

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  await refreshNuxtData('me')
  await navigateTo('/login')
}

const isActive = (path: string) =>
  path === '/' ? route.path === '/' || route.path.startsWith('/courses/') : route.path.startsWith(path)

// auth-страницы (вход, первый запуск, QR) — без сайдбара и топбара
const bare = computed(() =>
  ['/login', '/setup'].some(p => route.path === p || route.path.startsWith(`${p}/`)),
)

const profileOpen = ref(false)
const initials = computed(() =>
  (user.value?.pseudonym ?? '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(),
)
const roleLabel = computed(() => ({
  admin: 'Администратор',
  teacher: 'Учитель',
  student: 'Ученик',
} as Record<string, string>)[user.value?.role ?? ''] ?? '')

// пункты навигации — общие для сайдбара (десктоп) и дропдауна (мобильный)
const navItems = computed(() => {
  const items = [
    { to: '/grades', label: 'Оценки' },
    { to: '/', label: 'Курсы' },
  ]
  if (user.value?.role === 'admin') {
    items.push(
      { to: '/admin/users', label: 'Пользователи' },
      { to: '/admin/roles', label: 'Роли' },
    )
  }
  return items
})

// мобильная «Назад»: цель — ближайшая крошка-предок (последняя с to)
const backTo = computed(() => {
  for (let i = crumbs.value.length - 1; i >= 0; i--) {
    const c = crumbs.value[i]
    if (c?.to) return c.to
  }
  return undefined
})
</script>

<template>
  <main v-if="bare" class="auth-main">
    <slot />
    <NotificationToasts />
  </main>
  <div v-else class="shell">
    <aside class="sidebar">
      <NuxtLink to="/" class="brand">
        <img src="/logo.png" alt="Классная комната" class="brand-img">
      </NuxtLink>
      <nav v-if="user" class="side-nav">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="nav-link"
          :class="{ active: isActive(item.to) }"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>
      <div v-if="user" class="sidebar-foot">
        <span class="avatar" aria-hidden="true">{{ initials }}</span>
        <div class="sidebar-user">
          <span class="user-name">{{ user.pseudonym }}</span>
          <span class="user-role">{{ roleLabel }}</span>
        </div>
        <span class="tip tip-up">
          <button class="icon-btn" aria-label="Выйти" @click="logout">
            <Icon name="lucide:log-out" />
          </button>
          <span class="tip-body">Выйти</span>
        </span>
      </div>
    </aside>

    <div class="main-col">
      <header class="topbar">
        <!-- Мобильный хедер: меню + лого + «Назад» (крошки скрыты) -->
        <div v-if="user" class="topbar-menu">
          <AppDropdown>
            <template #trigger="{ open }">
              <button
                class="icon-btn"
                aria-label="Меню"
                aria-haspopup="menu"
                :aria-expanded="open"
              >
                <Icon :name="open ? 'lucide:x' : 'lucide:menu'" />
              </button>
            </template>
            <template #menu="{ close }">
              <NuxtLink
                v-for="item in navItems"
                :key="item.to"
                :to="item.to"
                :class="{ active: isActive(item.to) }"
                @click="close"
              >
                {{ item.label }}
              </NuxtLink>
            </template>
          </AppDropdown>
        </div>
        <NuxtLink to="/" class="topbar-brand">
          <img src="/logo.png" alt="Классная комната" class="brand-img">
        </NuxtLink>
        <NuxtLink v-if="backTo" :to="backTo" class="topbar-back">
          <Icon name="lucide:arrow-left" />
          Назад
        </NuxtLink>
        <nav v-if="crumbs.length" class="crumbs" aria-label="Хлебные крошки">
          <template v-for="(c, i) in crumbs" :key="i">
            <NuxtLink v-if="c.to" :to="c.to" class="crumb">{{ c.label }}</NuxtLink>
            <span v-else class="crumb current">{{ c.label }}</span>
            <span v-if="i < crumbs.length - 1" class="crumb-sep">/</span>
          </template>
        </nav>
        <div class="spacer" />
        <div v-if="user" class="dropdown">
          <button
            class="profile-btn"
            aria-haspopup="menu"
            :aria-expanded="profileOpen"
            @click="profileOpen = !profileOpen"
          >
            <span class="avatar avatar-sm" aria-hidden="true">{{ initials }}</span>
            <span class="profile-name">{{ user.pseudonym }}</span>
            <Icon name="lucide:chevron-down" class="profile-caret" />
          </button>
          <div v-if="profileOpen" class="dropdown-backdrop" @click="profileOpen = false" />
          <div v-if="profileOpen" class="dropdown-menu profile-menu" role="menu">
            <div class="profile-menu-head">
              <span class="avatar" aria-hidden="true">{{ initials }}</span>
              <div>
                <div class="profile-menu-name">{{ user.pseudonym }}</div>
                <div class="profile-menu-role">{{ roleLabel }}</div>
              </div>
            </div>
            <button role="menuitem" @click="logout">Выйти</button>
          </div>
        </div>
      </header>
      <main class="app-main">
        <slot />
      </main>
    </div>
    <NotificationToasts />
  </div>
</template>
