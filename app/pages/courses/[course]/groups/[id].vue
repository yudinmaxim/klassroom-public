<script setup lang="ts">
import type { CourseGroup } from '#shared/types'
import type { TableColumn } from '~/utils/table'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

const route = useRoute()
const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const slug = computed(() => course.value?.slug ?? '')
const gid = computed(() => String(route.params.id))
const canManage = computed(() => Boolean(coursePageData.value?.canManage))

interface RosterEntry { username: string, pseudonym: string }
const group = ref<CourseGroup | null>(null)
const roster = ref<RosterEntry[]>([])
const error = ref('')

async function load() {
  if (!slug.value || !gid.value) return
  error.value = ''
  try {
    const all = await $fetch<CourseGroup[]>(`/api/courses/${slug.value}/groups`)
    group.value = all.find(g => g.id === gid.value) ?? null
    if (!group.value) {
      error.value = 'Группа не найдена'
      return
    }
    const res = await $fetch<{ roster: RosterEntry[] }>(`/api/courses/${slug.value}/roster`)
    roster.value = res.roster
  } catch (e) {
    error.value = errText(e, 'Не удалось загрузить группу')
  }
}
watch([slug, gid], () => { void load() }, { immediate: true })

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [
        { label: 'Курсы', to: '/' },
        { label: c.title, to: `/courses/${c.slug}` },
        { label: 'Группы', to: `/courses/${c.slug}/groups` },
        { label: group.value?.title ?? '…' },
      ]
    : [{ label: 'Курсы', to: '/' }]
})

// --- название (?group=edit) ---
const groupModal = useRouteModal('group')
const editOpen = computed(() => groupModal.routeValue.value === 'edit')
const titleDraft = ref('')
const savingTitle = ref(false)
watch(group, (g) => { if (g) titleDraft.value = g.title }, { immediate: true })
watch(editOpen, (v) => { if (v && group.value) titleDraft.value = group.value.title })
const titleDirty = computed(() => !!group.value && titleDraft.value.trim() !== '' && titleDraft.value.trim() !== group.value.title)
async function saveTitle() {
  if (!group.value || !titleDirty.value || savingTitle.value) return
  savingTitle.value = true
  error.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/groups/${gid.value}`, {
      method: 'PATCH',
      body: { title: titleDraft.value.trim() },
    })
    await groupModal.close()
    await load()
  } catch (e) {
    error.value = errText(e, 'Не удалось переименовать группу')
  } finally {
    savingTitle.value = false
  }
}

// --- участники ---
const memberBusy = ref(false)
function pseudo(u: string) { return roster.value.find(r => r.username === u)?.pseudonym ?? u }

/** Кандидаты: roster минус члены группы, фильтр по поиску. */
const addOpen = ref(false)
const memberQuery = ref('')
function candidates() {
  const q = memberQuery.value.trim().toLowerCase()
  const members = group.value?.members ?? []
  return roster.value.filter(r =>
    !members.includes(r.username)
    && (!q || r.username.toLowerCase().includes(q) || r.pseudonym.toLowerCase().includes(q)),
  )
}

async function patchMembers(members: string[]) {
  if (!group.value || memberBusy.value) return
  memberBusy.value = true
  error.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/groups/${gid.value}`, {
      method: 'PATCH',
      body: { members },
    })
    await load()
  } catch (e) {
    error.value = errText(e, 'Не удалось обновить состав')
  } finally {
    memberBusy.value = false
  }
}
function addMember(username: string) {
  if (!group.value) return
  void patchMembers([...group.value.members, username])
  memberQuery.value = ''
  addOpen.value = false
}
function removeMember(username: string) {
  if (!group.value) return
  void patchMembers(group.value.members.filter(u => u !== username))
}

// состав группы — через общую DataTable
const memberRows = computed(() =>
  (group.value?.members ?? []).map(u => ({ username: u, pseudonym: pseudo(u) })),
)
const memberColumns = computed<TableColumn[]>(() => [
  { key: 'pseudonym', label: 'Псевдоним', primary: true },
  { key: 'username', label: 'Логин', muted: true },
  ...(canManage.value ? [{ key: 'actions', label: '', footer: true }] : []),
])

// --- удаление ---
const deleteOpen = ref(false)
const deleting = ref(false)
async function remove() {
  if (!group.value || deleting.value) return
  deleting.value = true
  error.value = ''
  try {
    await $fetch(`/api/courses/${slug.value}/groups/${gid.value}`, { method: 'DELETE' })
    await navigateTo(`/courses/${slug.value}/groups`)
  } catch (e) {
    error.value = errText(e, 'Не удалось удалить группу')
    deleting.value = false
  }
}
</script>

<template>
  <div v-if="group">
    <!-- topic-head, а не page-head: строка «заголовок + меню» не складывается
         в колонку на мобильном, как на страницах темы и задания -->
    <header class="topic-head mb-6">
      <h1 class="page-title">{{ group.title }}</h1>
      <AppDropdown v-if="canManage" class="topic-actions">
        <template #trigger>
          <IconBtn icon="lucide:ellipsis-vertical" label="Действия с группой" />
        </template>
        <template #menu="{ close }">
          <button @click="groupModal.open('edit'); close()">Редактировать</button>
          <button class="danger" @click="deleteOpen = true; close()">Удалить группу</button>
        </template>
      </AppDropdown>
    </header>

    <p v-if="error" class="error">{{ error }}</p>

    <div class="card">
      <SectionHead>
        Участники ({{ group.members.length }})
        <template v-if="canManage" #actions>
          <span class="relative">
            <IconBtn
              icon="lucide:plus"
              label="Добавить участника"
              @click="addOpen = !addOpen; memberQuery = ''"
            />
            <div v-if="addOpen" class="absolute top-full right-0 z-20 w-[260px] bg-card border border-line rounded-field shadow-[0_8px_24px_rgba(0,0,0,0.12)] p-2">
              <input
                v-model="memberQuery"
                placeholder="Поиск по имени или логину…"
                autofocus
                class="w-full mb-1-5"
                @keydown.esc="addOpen = false"
              >
              <div class="max-h-[220px] overflow-y-auto flex flex-col gap-0-5">
                <button
                  v-for="r in candidates()"
                  :key="r.username"
                  class="flex justify-between items-center gap-2 px-2 py-1-5 border-0 bg-transparent text-left rounded-control cursor-pointer text-sm hover:bg-accent-soft"
                  @click="addMember(r.username)"
                >
                  {{ r.pseudonym }}
                  <span class="muted text-xs">{{ r.username }}</span>
                </button>
                <p v-if="!candidates().length" class="muted m-1-5 text-xs">
                  {{ memberQuery ? 'Никого не найдено' : 'Все участники уже в группе' }}
                </p>
              </div>
            </div>
          </span>
        </template>
      </SectionHead>

      <DataTable
        :rows="memberRows"
        :columns="memberColumns"
        row-key="username"
        responsive
        empty-text="В группе пока никого нет."
      >
        <template #cell-actions="{ row }">
          <IconBtn
            icon="lucide:trash-2"
            label="Убрать"
            danger
            :disabled="memberBusy"
            @click.stop="removeMember(row.username)"
          />
        </template>
      </DataTable>
    </div>

    <!-- модалка редактирования -->
    <BaseModal
      v-if="editOpen"
      title="Редактировать группу"
      size="sm"
      sheet
      @close="groupModal.close"
    >
      <label>
        Название
        <input v-model="titleDraft" @keyup.enter="saveTitle">
      </label>
      <p v-if="error" class="error">{{ error }}</p>
      <template #foot>
        <button @click="groupModal.close">Отмена</button>
        <button
          class="primary"
          :disabled="savingTitle || !titleDirty"
          @click="saveTitle"
        >
          {{ savingTitle ? 'Сохраняю…' : 'Сохранить' }}
        </button>
      </template>
    </BaseModal>

    <ConfirmModal
      v-if="deleteOpen"
      title="Удалить группу?"
      :message="`«${group.title}» будет удалена. Назначенные ей темы, задания и посты не удалятся — они станут «безгрупповыми» и будут скрыты от учеников до переназначения.`"
      confirm-label="Удалить"
      danger
      @confirm="remove"
      @cancel="deleteOpen = false"
    />
  </div>
</template>
