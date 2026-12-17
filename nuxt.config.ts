// Демо-режим: DEMO=1 → SPA без Nitro (ssr:false), API обслуживает
// клиентский mock (app/utils/demo) через fetch-перехватчик.
import tailwindcss from '@tailwindcss/vite'
import { designTokensPlugin } from './build/design-tokens'

const isDemo = process.env.DEMO === '1'

export default defineNuxtConfig({
  compatibilityDate: '2026-11-11',

  ssr: !isDemo,

  modules: ['@nuxt/icon', '@nuxt/eslint'],

  icon: {
    // иконки как CSS-классы; внешние запросы к Iconify API исключены:
    // наборы бандлятся локально (доступность из РФ, приватность, specs/06)
    mode: 'css',
    serverBundle: { collections: ['lucide'] },
    clientBundle: {
      icons: [
        'lucide:user',
        'lucide:user-plus',
        'lucide:users',
        'lucide:plus',
        'lucide:x',
        'lucide:key-round',
        'lucide:log-out',
        'lucide:eye',
        'lucide:eye-off',
        'lucide:pencil',
        'lucide:trash-2',
        'lucide:qr-code',
        'lucide:send',
        'lucide:list',
        'lucide:filter',
        'lucide:arrow-left',
        'lucide:arrow-up',
        'lucide:arrow-down',
        'lucide:arrow-right',
        'lucide:chevron-down',
        'lucide:chevron-up',
        'lucide:paperclip',
        'lucide:download',
        'lucide:external-link',
        'lucide:refresh-cw',
        'lucide:grip-vertical',
        'lucide:chevron-left',
        'lucide:chevron-right',
        'lucide:ellipsis-vertical',
      ],
    },
  },

  css: ['~/assets/css/main.css', 'highlight.js/styles/github.css'],

  vite: {
    plugins: [
      tailwindcss(),
      designTokensPlugin(),
    ],
  },

  app: {
    // DEMO_BASE_URL — префикс деплоя (GitHub Pages: /klassroom-public/)
    baseURL: process.env.DEMO_BASE_URL ?? '/',
    head: {
      link: [{ rel: 'icon', type: 'image/png', href: '/icon.png' }],
    },
  },

  runtimeConfig: {
    // true → приложение работает на клиентском mock-API (app/utils/demo)
    public: {
      demo: isDemo,
    },
    // Секрет первичной настройки (задаётся через NUXT_SETUP_SECRET).
    setupSecret: '',
    // каталог аккаунтов users/ — вне content/, в git не попадает (specs/02-data-model.md)
    usersDir: './users',
    // роли (переопределения и собственные) — specs/08-roles-permissions.md
    rolesDir: './roles',
    // учебный контент — отдельный git-репозиторий, журнал истории (specs/03)
    contentDir: './content',
    // одноразовые QR-токены входа (specs/09)
    qrTokensDir: './qr-tokens',
    // пассивная активность пользователей (lastSeen + дни)
    activityDir: './activity',
  },

  nitro: {
    storage: {
      // файловые сессии (см. specs/02-data-model.md); переживают рестарт
      sessions: { driver: 'fs', base: './sessions' },
    },
  },
})
