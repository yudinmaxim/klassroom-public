<script setup lang="ts">
import type { Assignment, Submission, SubmissionVersion } from '#shared/types'
import { errText } from '#shared/errors'
import BaseModal from '~/components/BaseModal.vue'
import { useCourseContext } from '~/composables/useCourseContext'
import { onNotification } from '~/composables/useNotifications'

const route = useRoute()
const slug = computed(() => String(route.params.course))
const aid = computed(() => String(route.params.id))
// Вложенные страницы задания (редактор) рендерятся через <NuxtPage/>
const isChildPage = computed(() => route.name !== 'courses-course-assignments-id')
// вернулись из редактора — данные могли измениться, перечитываем
watch(isChildPage, (child) => { if (!child) void refresh() })

const { data, refresh, error: loadError } = await useFetch(
  `/api/courses/${slug.value}/assignments/${aid.value}`,
  // после сохранения в редакторе SSR payload-кэш может быть старым — перезапрашиваем
  { getCachedData: () => undefined },
)
if (loadError.value) {
  throw createError({ statusCode: 404, message: 'Задание не найдено', fatal: true })
}

const { data: coursePageData } = useCourseContext()
const canEdit = computed(() => coursePageData.value?.canAssignments ?? false)

const assignment = computed<Assignment | null>(() => data.value?.assignment ?? null)
const editUrl = computed(() => `/courses/${slug.value}/assignments/${aid.value}/edit`)

// вложения задания: ссылки в тексте открываются предпросмотром
const assignmentAttachmentUrl = (name: string) =>
  `/api/courses/${slug.value}/assignments/${aid.value}/attachments/${encodeURIComponent(name)}`
const assignmentFiles = computed(() =>
  (assignment.value?.attachments ?? []).map(n => ({ name: n, url: assignmentAttachmentUrl(n) })),
)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = assignment.value
    ? [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
        { label: 'Задания', to: `/courses/${slug.value}/assignments` },
        { label: assignment.value.title },
      ]
    : [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
      ]
})

const saveError = ref('')

const deleting = ref(false)
const publishModal = useRouteModal('publish')
const publishOpen = computed(() => publishModal.routeValue.value !== null)
const deleteOpen = ref(false)

async function confirmRemoveAssignment() {
  deleteOpen.value = false
  deleting.value = true
  try {
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}`, { method: 'DELETE' })
    await navigateTo(`/courses/${slug.value}`)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось удалить задание')
    deleting.value = false
  }
}

// --- сдача ученика ---
const ownSubmission = ref<Submission | null>(null)

async function loadOwnSubmission() {
  if (canEdit.value) return
  try {
    const res = await $fetch<{ submission: Submission | null }>(
      `/api/courses/${slug.value}/assignments/${aid.value}/submit`,
    )
    ownSubmission.value = res.submission
    // форма пересдачи предзаполнена текущим ответом
    answer.value = res.submission?.answer ?? ''
  } catch { /* нет доступа/не выдано — блок скрыт шаблоном */ }
}
if (!canEdit.value) void loadOwnSubmission()

const mySubmission = computed<Submission | null>(() => ownSubmission.value)
const studentStatusTitle = computed(() => {
  const s = mySubmission.value
  if (!s) return 'Вы не сдавали работу'
  return s.status === 'returned' ? 'Проверено' : 'Вы сдали на проверку'
})
const answer = ref('')
const submitBusy = ref(false)
const submitError = ref('')

// drag-and-drop чипов вложений сдачи в редактор ответа → markdown-ссылка на файл
const answerEditor = ref<{ highlight: (i: number, l: number) => void } | null>(null)

// --- редактор ответа + вложения сдачи ---
const attachBusy = ref(false)
const { data: meData } = useFetch<{ user?: { username?: string } }>('/api/auth/me', { key: 'me' })
const myUsername = computed(() => mySubmission.value?.username ?? meData.value?.user?.username ?? '')

function attachmentUrl(username: string, name: string): string {
  return `/api/courses/${slug.value}/assignments/${aid.value}/submissions/${username}/attachments/${encodeURIComponent(name)}`
}
function historyAttachmentUrl(username: string, file: string, name: string): string {
  return `/api/courses/${slug.value}/assignments/${aid.value}/submissions/${username}/history/${file}/attachments/${encodeURIComponent(name)}`
}
function attachmentsApi(username: string): string {
  return `/api/courses/${slug.value}/assignments/${aid.value}/submissions/${username}/attachments`
}

/** Списки файлов для навигации в модалке предпросмотра. */
function subFiles(username: string, names?: string[]) {
  return (names ?? []).map(n => ({ name: n, url: attachmentUrl(username, n) }))
}
function historyFiles(username: string, file: string, names: string[]) {
  return names.map(n => ({ name: n, url: historyAttachmentUrl(username, file, n) }))
}
async function uploadAttachment(file: File): Promise<boolean> {
  if (!myUsername.value) return false
  attachBusy.value = true
  submitError.value = ''
  try {
    const fd = new FormData()
    fd.append('file', file)
    await $fetch(attachmentsApi(myUsername.value), { method: 'POST', body: fd })
    await loadOwnSubmission()
    return true
  } catch (err) {
    submitError.value = errText(err, 'Не удалось загрузить файл')
    return false
  } finally {
    attachBusy.value = false
  }
}

/** Файлы, брошенные на редактор ответа из ОС: грузим во вложения сдачи. */
async function uploadOsAnswerFiles(files: File[]): Promise<string[]> {
  const names: string[] = []
  for (const f of files) {
    if (await uploadAttachment(f)) names.push(f.name)
  }
  return names
}

/** Выделить место в редакторе ответа (для подсветки ссылки на файл). */
function highlightAnswerRef(index: number, length: number) {
  answerEditor.value?.highlight(index, length)
}

async function removeAttachment(name: string) {
  // файл упоминается в ответе — не даём удалить «молча», показываем место
  const refs = attachmentRefMatches(answer.value, name)
  if (refs.length) {
    submitError.value = `Файл «${name}» используется в ответе (${refs.length} раз). Сначала уберите ссылки на него.`
    highlightAnswerRef(refs[0].index, refs[0].length)
    return
  }
  try {
    await $fetch(`${attachmentsApi(myUsername.value)}/${encodeURIComponent(name)}`, { method: 'DELETE' })
    await loadOwnSubmission()
  } catch { /* ignore */ }
}

// --- чат-обсуждение сдачи (боковая панель) ---
const { openThreadRoute: openChat, unread: chatUnreadMap, chatKey } = useSubmissionChat()
function chatUnread(c: { slug: string, aid: string, username: string }): number {
  return chatUnreadMap.value[chatKey(c)] ?? 0
}

async function submit() {
  if (!answer.value.trim()) return
  submitBusy.value = true
  submitError.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}/submit`, {
      method: 'POST',
      body: { answer: answer.value },
    })
    await refresh()
    await loadOwnSubmission()
  } catch (e) {
    submitError.value = errText(e, 'Не удалось сдать работу')
  } finally {
    submitBusy.value = false
  }
}

// --- сдачи (учитель) ---
const submissions = ref<Submission[]>([])
const subsNames = ref<Record<string, string>>({})
const subsLoading = ref(false)

async function loadSubmissions() {
  if (!canEdit.value) return
  subsLoading.value = true
  try {
    const res = await $fetch<{ submissions: Submission[], names: Record<string, string> }>(
      `/api/courses/${slug.value}/assignments/${aid.value}/submissions`,
    )
    submissions.value = res.submissions
    subsNames.value = res.names
  } catch { /* список не критичен для просмотра */ } finally {
    subsLoading.value = false
  }
}

if (canEdit.value) void loadSubmissions()

// live-обновление: выдача/отзыв/сдача по этому заданию
onMounted(() => onNotification((n) => {
  if (n.course !== slug.value || !n.url.includes(`/assignments/${aid.value}`)) return
  void refresh()
  if (canEdit.value) void loadSubmissions()
  else void loadOwnSubmission()
}))

const openSub = ref<string | null>(null)
// на мобильном раскрытая сдача показывается модалкой на весь экран
const isMobile = useMediaQuery('(max-width: 640px)')
const gradeForms = reactive<Record<string, { grade: number | null, feedback: string }>>({})
const gradeBusy = ref('')
const gradeError = ref('')

// --- история версий сдачи (лениво по клику) ---
const historyFor = ref<Record<string, SubmissionVersion[]>>({})
const historyOpen = ref<Record<string, boolean>>({})
const historyLoading = ref('')

async function toggleHistory(username: string) {
  if (historyOpen.value[username]) {
    historyOpen.value = { ...historyOpen.value, [username]: false }
    return
  }
  historyOpen.value = { ...historyOpen.value, [username]: true }
  if (historyFor.value[username]) return
  historyLoading.value = username
  try {
    const res = await $fetch<{ history: SubmissionVersion[] }>(
      `/api/courses/${slug.value}/assignments/${aid.value}/submissions/${username}`,
    )
    historyFor.value = { ...historyFor.value, [username]: res.history }
  } catch {
    historyFor.value = { ...historyFor.value, [username]: [] }
  } finally {
    historyLoading.value = ''
  }
}

function toggleSub(username: string) {
  openSub.value = openSub.value === username ? null : username
  if (!gradeForms[username]) {
    // предзаполняем уже выставленную оценку и комментарий, а не пустую форму
    const s = submissions.value.find(x => x.username === username)
    gradeForms[username] = { grade: s?.grade ?? null, feedback: s?.feedback ?? '' }
  }
}

// «Оценить» активна только при заполненных оценке и комментарии
function gradeReady(username: string): boolean {
  const f = gradeForms[username]
  return !!f && typeof f.grade === 'number' && String(f.feedback).trim() !== ''
}

// --- правило пересдачи: общее на задании + переопределения per-student ---
const resubmitBusy = ref('')
const RESUBMIT_STATES = ['', 'allow', 'deny'] as const
type ResubmitState = (typeof RESUBMIT_STATES)[number]

function resubmitOverrideOf(username: string): ResubmitState {
  const v = assignment.value?.resubmitOverrides?.[username]
  return v === undefined ? '' : v ? 'allow' : 'deny'
}

function resubmitStateLabel(username: string): string {
  const o = resubmitOverrideOf(username)
  if (o === 'allow') return 'разрешена'
  if (o === 'deny') return 'запрещена'
  return `по умолчанию (${assignment.value?.allowResubmit ? 'разрешена' : 'запрещена'})`
}

async function cycleResubmit(username: string) {
  const cur = resubmitOverrideOf(username)
  const next = RESUBMIT_STATES[(RESUBMIT_STATES.indexOf(cur) + 1) % RESUBMIT_STATES.length]
  resubmitBusy.value = username
  gradeError.value = ''
  try {
    await $fetch(
      `/api/courses/${slug.value}/assignments/${aid.value}/submissions/${username}/resubmit`,
      { method: 'PATCH', body: { allowed: next === '' ? null : next === 'allow' } },
    )
    await refresh()
  } catch (err) {
    gradeError.value = errText(err, 'Не удалось изменить правило пересдачи')
  } finally {
    resubmitBusy.value = ''
  }
}

async function grade(username: string) {
  gradeBusy.value = username
  gradeError.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/assignments/${aid.value}/grade/${username}`, {
      method: 'POST',
      body: gradeForms[username],
    })
    await loadSubmissions()
    await refresh()
  } catch (e) {
    gradeError.value = errText(e, 'Не удалось сохранить оценку')
  } finally {
    gradeBusy.value = ''
  }
}

const fmtDate = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
}
// «Сдано X · обновлено Y» — пустые/битые даты пропускаются
function datesLabel(submittedAt: string | null, updatedAt?: string | null): string {
  const parts: string[] = []
  const s = fmtDate(submittedAt)
  if (s) parts.push(`Сдано ${s}`)
  const u = fmtDate(updatedAt ?? null)
  if (u) parts.push(`обновлено ${u}`)
  return parts.join(' · ')
}
const typeLabel = (t: string) => (t === 'private' ? 'частное' : 'общее')
const statusLabel = (s: string) => (s === 'published' ? 'Выдано' : 'Не выдано')
const subStatusLabel = (s: string) =>
  ({ submitted: 'На проверке', returned: 'Проверено' })[s] ?? s
const pseudo = (u: string) => subsNames.value[u] ?? u
</script>

<template>
  <NuxtPage v-if="isChildPage" />
  <div v-else-if="assignment" class="course-page">
  <div class="course-content">
    <header class="topic-head mb-8">
      <div class="min-w-0 flex-1">
        <h1 class="page-title">{{ assignment.title }}</h1>
        <p class="muted mt-1">
          <template v-if="assignment.status === 'published'">{{ typeLabel(assignment.type) }} · </template>{{ statusLabel(assignment.status) }}
          <GroupChips :slug="slug" :groups="assignment.groups" />
          <template v-if="assignment.due"> · до {{ formatDate(assignment.due) }}</template>
          <template v-if="assignment.maxPoints"> · {{ assignment.maxPoints }} балл.</template>
          <template v-if="fmtDate(assignment.updatedAt)"> · обновлено {{ fmtDate(assignment.updatedAt) }}</template>
        </p>
      </div>
      <AppDropdown v-if="canEdit" class="topic-actions">
        <template #trigger>
          <IconBtn icon="lucide:ellipsis-vertical" label="Действия с заданием" />
        </template>
        <template #menu="{ close }">
          <button v-if="assignment.status === 'draft'" @click="publishModal.open('1'); close()">Выдать задание</button>
          <button @click="navigateTo(editUrl); close()">Редактировать</button>
          <button class="danger" :disabled="deleting" @click="deleteOpen = true; close()">Удалить</button>
        </template>
      </AppDropdown>
      <div v-else-if="mySubmission" class="topic-actions">
        <button class="small relative whitespace-nowrap" @click="openChat({ slug, aid, username: myUsername, label: 'Ваша сдача' })">
          Обсуждение
          <span v-if="chatUnread({ slug, aid, username: myUsername })" class="unread-dot-corner" />
        </button>
      </div>
    </header>
    <!-- Просмотр -->
    <div>
      <h2>Задание</h2>
      <MdBody :html="assignment.html" :files="assignmentFiles" />
      <FileChips
        v-if="assignment.attachments?.length"
        :files="assignment.attachments"
        :href-for="assignmentAttachmentUrl"
      />
      <LinkList
        v-if="assignment.links.length"
        :links="assignment.links"
        :course="slug"
        :entity="`assign:${assignment.id}`"
        :show-stats="canEdit"
      />

      <!-- Сдача ученика -->
      <div v-if="!canEdit && assignment.status === 'published'" class="mt-6 border-t border-t-line pt-4">
        <h2>{{ studentStatusTitle }}</h2>
        <template v-if="mySubmission">
          <p class="muted">
            <template v-if="mySubmission.grade !== null">Оценка: <strong>{{ mySubmission.grade }}</strong> · </template><template v-if="fmtDate(mySubmission.submittedAt)">Сдано {{ fmtDate(mySubmission.submittedAt) }}</template>
          </p>
          <div class="card my-2-5">
            <strong>Ваш ответ:</strong>
            <MdBody
              :html="mySubmission.html"
              :files="subFiles(myUsername, mySubmission.attachments)"
              class="mt-1-5 text-md"
            />
            <div v-if="mySubmission.feedback" class="card card-nested">
              <strong>Комментарий учителя:</strong>
              <p class="whitespace-pre-wrap mt-1-5">{{ mySubmission.feedback }}</p>
            </div>
          </div>
          <template v-if="assignment.canResubmit">
            <h3 class="mt-3-5 mb-2">Ответ на задание</h3>
            <MdEditorField
              ref="answerEditor"
              v-model="answer"
              :attachments="mySubmission?.attachments ?? []"
              :on-os-files="uploadOsAnswerFiles"
              :attachment-url="(n: string) => attachmentUrl(myUsername, n)"
              compact
              class="mt-2-5"
            />
            <div class="row mt-2-5">
              <AttachmentField
                :items="mySubmission?.attachments ?? []"
                :busy="attachBusy"
                :link-for="(n: string) => attachmentUrl(myUsername, n)"
                draggable
                @upload="uploadAttachment"
                @remove="removeAttachment"
              />
              <span class="muted text-xs leading-[1.5]">
                до 10 МБ · файл можно перетащить прямо в текст или из чипа — в текст.
                В тексте: <code>![подпись](имя.png)</code> — картинка, <code>[имя.pdf](имя.pdf)</code> — ссылка.
                Удалить файл, который упоминается в ответе, нельзя.
              </span>
            </div>
          </template>
          <p v-else class="muted mt-2-5">
            Пересдача запрещена — преподаватель не разрешил сдавать работу повторно.
          </p>
        </template>
        <template v-else>
          <h3 class="mt-3-5 mb-2">Ответ на задание</h3>
          <MdEditorField
            ref="answerEditor"
            v-model="answer"
            :attachments="mySubmission?.attachments ?? []"
            :on-os-files="uploadOsAnswerFiles"
            :attachment-url="(n: string) => attachmentUrl(myUsername, n)"
            compact
            class="mt-2-5"
          />
        </template>
        <p v-if="submitError" class="error">{{ submitError }}</p>
        <button
          v-if="!mySubmission || assignment.canResubmit"
          class="primary mt-2"
          :disabled="submitBusy || !answer.trim()"
          @click="submit"
        >
          {{ submitBusy ? 'Отправляю…' : mySubmission ? 'Пересдать' : 'Сдать' }}
        </button>
      </div>
      <p v-else-if="!canEdit" class="muted mt-6">
        Задание {{ statusLabel(assignment.status).toLowerCase() }}.
      </p>

      <!-- Сдачи учителя -->
      <div v-if="canEdit" class="mt-6 border-t border-t-line pt-4">
        <h2>Сдачи ({{ submissions.length }})</h2>
        <p v-if="subsLoading" class="muted">Загрузка…</p>
        <p v-else-if="!submissions.length" class="muted">Сдач пока нет.</p>
        <div v-for="s in submissions" :key="s.username" class="card mb-2-5">
          <!-- шапка карточки: на узком экране мета-блок переносится под имя -->
          <div
            class="sub-head flex flex-wrap items-center gap-x-2 gap-y-1 cursor-pointer rounded-control px-1 py-0-5 -mx-1 -my-0-5"
            :aria-expanded="openSub === s.username"
            @click="toggleSub(s.username)"
          >
            <div class="min-w-0 flex-1">
              <strong>{{ pseudo(s.username) }}</strong>
              <span class="muted"> · {{ s.username }}</span>
            </div>
            <span class="chip" :class="s.status === 'submitted' ? 'chip-accent' : 'chip-muted'">
              {{ subStatusLabel(s.status) }}
            </span>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span v-if="openSub !== s.username && datesLabel(s.submittedAt, s.updatedAt)" class="muted">
                {{ datesLabel(s.submittedAt, s.updatedAt) }}
              </span>
              <span v-if="s.grade !== null"><strong>{{ s.grade }}</strong></span>
            </div>
            <!-- кнопки держим вместе: глаз не переносится отдельно от «Обсуждения» -->
            <div class="ml-auto flex items-center gap-1-5">
              <button
                class="small relative shrink-0 whitespace-nowrap"
                @click.stop="openChat({ slug, aid, username: s.username, label: pseudo(s.username) })"
              >
                Обсуждение
                <span v-if="chatUnread({ slug, aid, username: s.username })" class="unread-dot-corner" />
              </button>
              <IconBtn
                icon="lucide:eye"
                :label="openSub === s.username ? 'Скрыть сдачу' : 'Открыть сдачу'"
                class="tip-end"
                @click.stop="toggleSub(s.username)"
              />
            </div>
          </div>
          <!-- на мобильном тело сдачи и история открываются на весь экран -->
          <component
            :is="isMobile ? BaseModal : 'div'"
            v-if="openSub === s.username"
            :class="isMobile ? '' : 'mt-2-5'"
            v-bind="isMobile
              ? { title: `Сдача — ${pseudo(s.username)}`, fullscreen: true, onClose: () => { openSub = null } }
              : {}"
          >
            <!-- Текущая версия сдачи -->
            <div class="border border-line rounded-field px-3-5 py-3 bg-card">
              <div class="flex flex-wrap justify-between items-baseline gap-x-3 gap-y-1">
                <strong>Ответ учащегося</strong>
                <span class="muted">
                  <template v-if="datesLabel(s.submittedAt, s.updatedAt)">{{ datesLabel(s.submittedAt, s.updatedAt) }} · </template>{{ subStatusLabel(s.status) }}<template v-if="s.grade !== null"> · оценка: <strong>{{ s.grade }}</strong></template>
                </span>
              </div>
              <MdBody
                class="mt-2 mb-0 text-md"
                :html="s.html"
                :files="subFiles(s.username, s.attachments)"
              />
              <FileChips
                v-if="s.attachments?.length"
                :files="s.attachments"
                :href-for="(n: string) => attachmentUrl(s.username, n)"
              />
              <div v-if="s.feedback" class="card card-nested">
                <strong>Комментарий учителя:</strong>
                <p class="whitespace-pre-wrap mt-1-5 mb-0 text-sm">{{ s.feedback }}</p>
              </div>
            </div>

            <!-- История версий — как диалог -->
            <div class="mt-3">
              <button class="small" @click="toggleHistory(s.username)">
                {{ historyOpen[s.username] ? 'Скрыть историю' : 'Показать историю' }}
                <template v-if="historyFor[s.username]?.length"> ({{ historyFor[s.username].length }})</template>
              </button>
              <p v-if="historyLoading === s.username" class="muted mt-1-5">Загрузка…</p>
              <p v-else-if="historyOpen[s.username] && !historyFor[s.username]?.length" class="muted mt-1-5">
                Предыдущих версий нет — это первая сдача.
              </p>
              <div v-else-if="historyOpen[s.username]" class="flex flex-col gap-2 mt-2-5">
                <div
                  v-for="(v, i) in historyFor[s.username]"
                  :key="v.submittedAt"
                  class="px-3 py-2-5 bg-bg-soft border border-line border-l-[3px] border-l-[color-mix(in_srgb,var(--accent)_55%,var(--line))] rounded-control [&_.card-nested]:bg-card"
                >
                  <div class="flex flex-wrap justify-between items-baseline gap-x-3 gap-y-1">
                    <strong>Версия {{ i + 1 }}</strong>
                    <span class="muted">
                      <template v-if="fmtDate(v.submittedAt)">{{ fmtDate(v.submittedAt) }} · </template><template v-if="v.grade !== null">оценка: <strong>{{ v.grade }}</strong></template>
                    </span>
                  </div>
                  <MdBody
                    class="mt-2 mb-0 text-md"
                    :html="v.html"
                    :files="historyFiles(s.username, v.file, v.attachments)"
                  />
                  <FileChips
                    v-if="v.attachments.length"
                    :files="v.attachments"
                    :href-for="(n: string) => historyAttachmentUrl(s.username, v.file, n)"
                  />
                  <div v-if="v.feedback" class="card card-nested">
                    <strong>Комментарий учителя:</strong>
                    <p class="whitespace-pre-wrap mt-1-5 mb-0 text-sm">{{ v.feedback }}</p>
                  </div>
                </div>
              </div>
            </div>

            <div class="form mt-7">
              <h3 class="m-0 text-lg">Оценивание</h3>
              <div class="flex flex-wrap items-center gap-2">
                <label class="flex items-center gap-2">
                  Оценка
                  <input
                    v-model.number="gradeForms[s.username].grade"
                    type="number"
                    min="0"
                    :max="assignment.maxPoints ?? 1000"
                    class="w-[90px] flex-none"
                  >
                </label>
                <label
                  class="check"
                  title="Клик переключает: по умолчанию → разрешена → запрещена"
                >
                  <input
                    type="checkbox"
                    :checked="resubmitOverrideOf(s.username) === 'allow'"
                    :indeterminate.prop="resubmitOverrideOf(s.username) === ''"
                    :disabled="resubmitBusy === s.username"
                    @click.prevent="cycleResubmit(s.username)"
                  >
                  <span>
                    Пересдача
                    <span class="muted">— {{ resubmitStateLabel(s.username) }}</span>
                  </span>
                </label>
              </div>
              <label>
                Комментарий
                <textarea v-model="gradeForms[s.username].feedback" rows="3" />
              </label>
              <button
                class="primary"
                :disabled="gradeBusy === s.username || !gradeReady(s.username)"
                :title="gradeReady(s.username) ? '' : 'Заполните оценку и комментарий'"
                @click="grade(s.username)"
              >
                {{ gradeBusy === s.username ? 'Сохраняю…' : 'Оценить' }}
              </button>
            </div>
          </component>
        </div>
        <p v-if="gradeError" class="error">{{ gradeError }}</p>
      </div>
    </div>

    <PublishAssignmentModal
      v-if="publishOpen && assignment"
      :slug="slug"
      :assignment-id="aid"
      :title="assignment.title"
      @close="publishModal.close()"
      @changed="publishModal.close(); refresh()"
    />

    <ConfirmModal
      v-if="deleteOpen"
      title="Удалить задание?"
      message="Задание будет удалено вместе со всеми сдачами и комментариями."
      confirm-label="Удалить"
      danger
      @confirm="confirmRemoveAssignment"
      @cancel="deleteOpen = false"
    />
  </div>
</div></template>
