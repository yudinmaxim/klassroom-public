<script setup lang="ts">
import type { UserActivity, UserPublic } from '#shared/types'
import type { TableColumn } from '~/utils/table'
import { errText } from '#shared/errors'
import { copyText } from '~/utils/clipboard'
import QRCode from 'qrcode'

const { data: rolesData } = await useFetch('/api/roles')

useBreadcrumbs().value = [{ label: 'Курсы', to: '/' }, { label: 'Пользователи' }]

interface MembershipEntry { slug: string, title: string, groups: string[] }
interface UsersResponse {
  users: UserPublic[]
  total: number
  page: number
  pageSize: number
  memberships: Record<string, MembershipEntry[]>
  options: { courses: Array<{ slug: string, title: string }>, groups: string[] }
}

// --- список с серверными фильтрами и пагинацией ---
const users = ref<UserPublic[]>([])
const total = ref(0)
const memberships = ref<Record<string, MembershipEntry[]>>({})
const options = ref<UsersResponse['options']>({ courses: [], groups: [] })
const page = ref(1)
const pageSize = ref(20)
const listLoading = ref(false)
const listError = ref('')

const filterQuery = ref('')
const filterRole = ref('')
const filterCourse = ref('')
const filterGroup = ref('')

async function loadUsers() {
  listLoading.value = true
  listError.value = ''
  try {
    const params = new URLSearchParams()
    if (filterQuery.value.trim()) params.set('q', filterQuery.value.trim())
    if (filterRole.value) params.set('role', filterRole.value)
    if (filterCourse.value) params.set('course', filterCourse.value)
    if (filterGroup.value) params.set('group', filterGroup.value)
    params.set('page', String(page.value))
    params.set('pageSize', String(pageSize.value))
    const res = await $fetch<UsersResponse>(`/api/users?${params}`)
    users.value = res.users
    total.value = res.total
    memberships.value = res.memberships
    options.value = res.options
  } catch (e) {
    listError.value = errText(e, 'Не удалось загрузить пользователей')
  } finally {
    listLoading.value = false
  }
}

const hasFilters = computed(() =>
  Boolean(filterQuery.value.trim() || filterRole.value || filterCourse.value || filterGroup.value),
)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))

/** Номера страниц для пагинации: [1,2,…,X,…,last] с пропуском середин. */
const pageNumbers = computed<(number | '…')[]>(() => {
  const n = totalPages.value
  const cur = page.value
  if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1)
  const set = new Set([1, 2, n - 1, n, cur - 1, cur, cur + 1])
  const sorted = [...set].filter(x => x >= 1 && x <= n).sort((a, b) => a - b)
  const out: (number | '…')[] = []
  let prev = 0
  for (const x of sorted) {
    if (x - prev > 1) out.push('…')
    out.push(x)
    prev = x
  }
  return out
})

// дебаунс на изменения фильтров → страница 1 + перезагрузка
let filterTimer: ReturnType<typeof setTimeout> | undefined
watch([filterQuery, filterRole, filterCourse, filterGroup], () => {
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    page.value = 1
    void loadUsers()
  }, 300)
})

function goToPage(p: number) {
  if (p < 1 || p > totalPages.value || p === page.value) return
  page.value = p
  void loadUsers()
}
function setPageSize(n: number) {
  pageSize.value = n
  page.value = 1
  void loadUsers()
}

// --- пассивная активность (users.activity.view; без пермишена колонка скрыта) ---
const activity = ref<Record<string, UserActivity>>({})
const showActivity = ref(false)

async function loadActivity() {
  try {
    const res = await $fetch<{ activity: Record<string, UserActivity> }>('/api/users/activity')
    activity.value = res.activity
    showActivity.value = true
  } catch { /* нет пермишена users.activity.view — колонку не показываем */ }
}

function formatSeen(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  if (sameDay) return `сегодня ${time}`
  return `${d.toLocaleDateString('ru-RU')} ${time}`
}

function seenText(username: string): string {
  const a = activity.value[username]
  if (!a?.lastSeenAt) return '—'
  const days = a.days.length ? ` · ${a.days.length} дн.` : ''
  return `${formatSeen(a.lastSeenAt)}${days}`
}

onMounted(() => { void loadUsers(); void loadActivity() })

const roles = computed(() => rolesData.value?.roles ?? [])
const roleTitle = (name: string) => roles.value.find(r => r.name === name)?.title ?? name

/** Уникальные названия групп пользователя по всем курсам (в пределах страницы). */
function groupTitles(username: string): string[] {
  const titles = (memberships.value[username] ?? []).flatMap(m => m.groups)
  return [...new Set(titles)]
}

const columns = computed<TableColumn[]>(() => [
  { key: 'username', label: 'Логин', primary: true },
  { key: 'pseudonym', label: 'Псевдоним' },
  { key: 'role', label: 'Роль', muted: true },
  { key: 'courses', label: 'Курсы' },
  { key: 'groups', label: 'Группы' },
  { key: 'createdAt', label: 'Создан', muted: true, nowrap: true },
  ...(showActivity.value ? [{ key: 'activity', label: 'Активность', muted: true }] : []),
  { key: 'actions', label: '', footer: true },
])

// --- мобильный вид фильтров: компактная сводка + bottom sheet ---
const isMobile = useMediaQuery('(max-width: 640px)')
const filtersOpen = ref(false)
const activeFilters = computed(() => {
  const out: Array<{ key: string, label: string }> = []
  if (filterQuery.value.trim()) out.push({ key: 'q', label: filterQuery.value.trim() })
  if (filterRole.value) out.push({ key: 'role', label: roleTitle(filterRole.value) })
  if (filterCourse.value) {
    out.push({
      key: 'course',
      label: options.value.courses.find(c => c.slug === filterCourse.value)?.title ?? filterCourse.value,
    })
  }
  if (filterGroup.value) out.push({ key: 'group', label: filterGroup.value })
  return out
})
function clearFilters() {
  filterQuery.value = ''
  filterRole.value = ''
  filterCourse.value = ''
  filterGroup.value = ''
}

const error = ref('')

// пароль показывается один раз, сразу после создания/сброса
const revealedSecret = ref('')

// индикация «скопировано» на кнопке копирования QR-ссылки
const copiedQr = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
function flashCopied() {
  copiedQr.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => { copiedQr.value = false }, 1500)
}

// Панель пользователя живёт в ?user=<username|new>: undefined — закрыта,
// null — создание, объект — редактирование. Список пагинирован/фильтрован,
// поэтому для deep-link догружаем пользователя отдельным запросом.
const userModal = useRouteModal('user')
const panelUserExtra = ref<UserPublic | null>(null)
const panelUser = computed<UserPublic | null | undefined>(() => {
  const v = userModal.routeValue.value
  if (v === null) return undefined
  if (v === 'new') return null
  return users.value.find(u => u.username === v) ?? panelUserExtra.value ?? undefined
})
watch(() => userModal.routeValue.value, async (v) => {
  panelUserExtra.value = null
  if (!v || v === 'new' || users.value.some(u => u.username === v)) return
  try {
    const res = await $fetch<UsersResponse>('/api/users?pageSize=100')
    panelUserExtra.value = res.users.find(u => u.username === v) ?? null
  } catch { /* панель просто не откроется */ }
}, { immediate: true })

function onSaved(generatedPassword?: string) {
  if (generatedPassword) revealedSecret.value = generatedPassword
  void userModal.close()
  void loadUsers()
}

const resetting = ref<string | null>(null)
const resetTarget = ref<UserPublic | null>(null)

async function confirmResetPassword() {
  const u = resetTarget.value
  resetTarget.value = null
  if (!u) return
  error.value = ''
  resetting.value = u.username
  try {
    const res = await $fetch<{ generatedPassword?: string }>(
      `/api/users/${u.username}/password`,
      { method: 'POST', body: {} },
    )
    if (res.generatedPassword) revealedSecret.value = res.generatedPassword
    await refresh()
  } catch (e) {
    error.value = errText(e, 'Не удалось сбросить пароль')
  } finally {
    resetting.value = null
  }
}

// --- QR-вход ---
const qrUser = ref<UserPublic | null>(null)
const qrTtl = ref<'class' | 'home'>('class')
const qrImage = ref('')
const qrUrl = ref('')
const qrExpires = ref('')
const qrError = ref('')
const qrBusy = ref(false)
// адреса, по которым ссылку сможет открыть телефон (локалхост → LAN-IP)
const qrBases = ref<string[]>([])
const qrBase = ref('')
let qrToken = ''

async function renderQr() {
  if (!qrToken || !qrBase.value) return
  qrUrl.value = `${qrBase.value}/login/qr?t=${qrToken}`
  qrImage.value = await QRCode.toDataURL(qrUrl.value, { width: 240, margin: 1 })
}

watch(qrBase, () => { void renderQr() })

async function copyQrUrl() {
  if (await copyText(qrUrl.value)) flashCopied()
}

function closeQr() {
  qrUser.value = null
  qrImage.value = ''
  qrUrl.value = ''
  qrToken = ''
  qrBases.value = []
}
async function generateQr() {
  if (!qrUser.value) return
  qrError.value = ''
  qrBusy.value = true
  try {
    const res = await $fetch<{ token: string, expiresAt: string, bases?: string[] }>(
      `/api/users/${qrUser.value.username}/qr`,
      { method: 'POST', body: { ttl: qrTtl.value } },
    )
    qrToken = res.token
    qrBases.value = res.bases?.length ? res.bases : [window.location.origin]
    // по умолчанию — не-localhost адрес; приоритет 192.168 > 10.x > 172.x > прочие
    const rank = (b: string) => {
      const ip = b.match(/\d+\.\d+\.\d+\.\d+/)?.[0] ?? ''
      if (ip.startsWith('192.168.')) return 0
      if (ip.startsWith('10.')) return 1
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2
      return ip ? 3 : 4
    }
    qrBase.value = [...qrBases.value].sort((a, b) => rank(a) - rank(b))[0]!
    await renderQr()
    qrExpires.value = new Date(res.expiresAt).toLocaleString('ru-RU')
  } catch (e) {
    qrError.value = errText(e, 'Не удалось создать QR-код')
  } finally {
    qrBusy.value = false
  }
}


</script>

<template>
  <PageShell head-inline>
    <template #title>Пользователи</template>
    <template #actions>
      <IconBtn icon="lucide:plus" label="Создать аккаунт" @click="userModal.open('new')" />
    </template>

    <SecretReveal v-if="revealedSecret" :secret="revealedSecret" @hide="revealedSecret = ''" />

    <div v-if="qrUser" class="card">
      <div class="row">
        <h2 class="m-0">QR-вход для {{ qrUser.pseudonym }}</h2>
        <div class="spacer" />
        <button class="small" @click="closeQr">Закрыть</button>
      </div>
      <p class="muted">
        Одноразовая ссылка для входа без пароля. Ученик сканирует QR камерой телефона —
        и сразу попадает в свой аккаунт. Новая генерация отменяет прежнюю ссылку.
      </p>
      <div class="row gap-3 flex-wrap items-end">
        <label class="min-w-[220px]">
          Срок действия
          <select v-model="qrTtl" @change="qrImage = ''">
            <option value="class">15 минут (раздать в классе)</option>
            <option value="home">7 дней (ссылка на дом)</option>
          </select>
        </label>
        <button class="primary" :disabled="qrBusy" @click="generateQr">Создать QR</button>
      </div>
      <label v-if="qrImage && qrBases.length > 1" class="mt-3 max-w-[340px]">
        Адрес для телефона
        <select v-model="qrBase">
          <option v-for="b in qrBases" :key="b" :value="b">{{ b }}</option>
        </select>
      </label>
      <p v-if="qrError" class="error mt-2-5">{{ qrError }}</p>
      <div v-if="qrImage" class="mt-3-5">
        <img :src="qrImage" alt="QR-код входа" class="border border-line rounded-control">
        <p class="muted mt-2">Действует до {{ qrExpires }} · одноразовый</p>
        <p class="muted break-all mt-1">{{ qrUrl }}</p>
        <button class="small" @click="copyQrUrl">
          {{ copiedQr ? 'Скопировано ✓' : 'Скопировать ссылку' }}
        </button>
      </div>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="card">
      <h2>Все аккаунты</h2>
      <!-- десктоп: полный ряд фильтров -->
      <div v-if="!isMobile" class="row gap-2 flex-wrap mb-3">
        <input
          v-model="filterQuery"
          placeholder="Логин или имя…"
          class="max-w-[220px]"
        >
        <select v-model="filterRole" class="max-w-[160px]">
          <option value="">Все роли</option>
          <option v-for="r in roles" :key="r.name" :value="r.name">{{ r.title }}</option>
        </select>
        <select v-model="filterCourse" class="max-w-[220px]">
          <option value="">Все курсы</option>
          <option v-for="c in options.courses" :key="c.slug" :value="c.slug">{{ c.title }}</option>
        </select>
        <select v-model="filterGroup" class="max-w-[180px]">
          <option value="">Все группы</option>
          <option v-for="g in options.groups" :key="g" :value="g">{{ g }}</option>
        </select>
        <button v-if="hasFilters" class="small" @click="clearFilters">
          Сбросить
        </button>
      </div>
      <!-- мобильный: компактная сводка выбранного + фильтры в bottom sheet -->
      <div v-else class="flex flex-wrap items-center gap-2 mb-3">
        <button class="small" @click="filtersOpen = true">Фильтры</button>
        <span v-for="f in activeFilters" :key="f.key" class="chip chip-accent">{{ f.label }}</span>
        <button v-if="hasFilters" class="small" @click="clearFilters">Сбросить</button>
      </div>
      <p v-if="listLoading" class="muted">Загрузка…</p>
      <p v-else-if="listError" class="error">{{ listError }}</p>
      <DataTable
        v-else
        :rows="users"
        :columns="columns"
        row-key="username"
        responsive
        :empty-text="hasFilters ? 'Никого не найдено по фильтрам.' : 'Аккаунтов пока нет.'"
      >
        <template #cell-pseudonym="{ row }"><strong>{{ row.pseudonym }}</strong></template>
        <template #cell-role="{ row }">{{ roleTitle(row.role) }}</template>
        <template #cell-courses="{ row }">
          <template v-if="memberships[row.username]?.length">
            <NuxtLink
              v-for="m in memberships[row.username]"
              :key="m.slug"
              :to="`/courses/${m.slug}`"
              class="chip chip-accent mr-1 mb-0-5 no-underline hover:underline"
            >{{ m.title }}</NuxtLink>
          </template>
          <span v-else class="muted">—</span>
        </template>
        <template #cell-groups="{ row }">
          <template v-if="groupTitles(row.username).length">
            <span
              v-for="t in groupTitles(row.username)"
              :key="t"
              class="chip chip-accent mr-1 mb-0-5"
            >{{ t }}</span>
          </template>
          <span v-else class="muted">—</span>
        </template>
        <template #cell-createdAt="{ row }">{{ formatDate(row.createdAt, 'D MMMM YYYY') }}</template>
        <template #cell-activity="{ row }">
          <span :title="activity[row.username]?.days.slice(-14).join('\n') ?? ''">
            {{ seenText(row.username) }}
          </span>
        </template>
        <template #cell-actions="{ row }">
          <IconBtn icon="lucide:pencil" label="Редактировать" @click="userModal.open(row.username)" />
          <IconBtn
            icon="lucide:key-round"
            label="Сбросить пароль"
            :disabled="resetting === row.username"
            @click="resetTarget = row; qrUser = null"
          />
          <IconBtn
            icon="lucide:qr-code"
            label="QR-вход"
            @click="qrUser = row; resetTarget = null; qrImage = ''; qrUrl = ''; qrToken = ''; qrBases = []; qrBase = ''"
          />
        </template>
      </DataTable>

      <div v-if="total > 0" class="row gap-2-5 items-center mt-3 flex-wrap">
        <span class="muted text-xs">
          {{ total }} акк. · стр. {{ page }} из {{ totalPages }}
        </span>
        <div class="spacer" />
        <select
          v-if="totalPages > 1"
          :value="pageSize"
          class="w-auto"
          @change="setPageSize(Number(($event.target as HTMLSelectElement).value))"
        >
          <option :value="10">10 / стр.</option>
          <option :value="20">20 / стр.</option>
          <option :value="50">50 / стр.</option>
        </select>
        <span class="inline-flex gap-1 items-center">
          <button class="small" :disabled="page <= 1 || listLoading" @click="goToPage(page - 1)">←</button>
          <template v-for="(p, i) in pageNumbers" :key="i">
            <span v-if="p === '…'" class="px-0-5 text-muted">…</span>
            <button
              v-else
              class="small"
              :class="{ 'bg-accent text-accent-ink border-accent': p === page }"
              :disabled="listLoading"
              @click="goToPage(p)"
            >{{ p }}</button>
          </template>
          <button class="small" :disabled="page >= totalPages || listLoading" @click="goToPage(page + 1)">→</button>
        </span>
      </div>
    </div>

    <UserPanel
      v-if="panelUser !== undefined"
      :user="panelUser"
      :roles="roles"
      @close="userModal.close"
      @saved="onSaved"
    />

    <BaseModal
      v-if="filtersOpen"
      title="Фильтры"
      size="sm"
      sheet
      @close="filtersOpen = false"
    >
      <div class="flex flex-col gap-3">
        <label>
          Поиск
          <input v-model="filterQuery" placeholder="Логин или имя…">
        </label>
        <!-- опции кнопками: нативный select в шите открывает невидимый системный список -->
        <div>
          <span class="muted text-sm">Роль</span>
          <div class="flex flex-wrap gap-1-5 mt-1">
            <button class="small" :class="{ primary: !filterRole }" @click="filterRole = ''">Все</button>
            <button
              v-for="r in roles"
              :key="r.name"
              class="small"
              :class="{ primary: filterRole === r.name }"
              @click="filterRole = r.name"
            >{{ r.title }}</button>
          </div>
        </div>
        <div>
          <span class="muted text-sm">Курс</span>
          <div class="flex flex-wrap gap-1-5 mt-1">
            <button class="small" :class="{ primary: !filterCourse }" @click="filterCourse = ''">Все</button>
            <button
              v-for="c in options.courses"
              :key="c.slug"
              class="small"
              :class="{ primary: filterCourse === c.slug }"
              @click="filterCourse = c.slug"
            >{{ c.title }}</button>
          </div>
        </div>
        <div>
          <span class="muted text-sm">Группа</span>
          <div class="flex flex-wrap gap-1-5 mt-1">
            <button class="small" :class="{ primary: !filterGroup }" @click="filterGroup = ''">Все</button>
            <button
              v-for="g in options.groups"
              :key="g"
              class="small"
              :class="{ primary: filterGroup === g }"
              @click="filterGroup = g"
            >{{ g }}</button>
          </div>
        </div>
      </div>
      <template #foot>
        <button v-if="hasFilters" @click="clearFilters">Сбросить</button>
        <button class="primary" @click="filtersOpen = false">Готово</button>
      </template>
    </BaseModal>

    <ConfirmModal
      v-if="resetTarget"
      title="Сбросить пароль?"
      :message="`Пароль пользователя «${resetTarget.pseudonym}» будет сброшен, все его активные сессии завершатся. Новый пароль показывается один раз.`"
      confirm-label="Сбросить пароль"
      danger
      @confirm="confirmResetPassword"
      @cancel="resetTarget = null"
    />
  </PageShell>
</template>
