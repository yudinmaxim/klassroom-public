<script setup lang="ts">
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'
import { useCourseGroups } from '~/composables/useCourseGroups'
import { onNotification } from '~/composables/useNotifications'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const canManage = computed(() => coursePageData.value?.canManage ?? false)

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [{ label: 'Курсы', to: '/' }, { label: c.title, to: `/courses/${c.slug}` }, { label: 'Учащиеся' }]
    : [{ label: 'Курсы', to: '/' }]
})

// Ростер — отдельный запрос, только на этой вкладке
const { data: rosterData, refresh: refreshRoster } = await useFetch<{ roster: Array<{ username: string, pseudonym: string }> }>(
  `/api/courses/${course.value?.slug}/roster`,
)
const roster = computed(() => rosterData.value?.roster ?? [])
const rosterUsernames = computed(() => roster.value.map(s => s.username))

// группы курса — для колонки «Группы» и действия «Добавить в группу»
const { groups: courseGroups, refresh: refreshGroups } = useCourseGroups(computed(() => course.value?.slug ?? ''))
function groupsOf(username: string): string[] {
  return (courseGroups.value ?? [])
    .filter(g => g.members.includes(username))
    .map(g => g.title)
}

// --- добавление ученика в группу ---
const groupBusy = ref(false)
async function addToGroup(username: string, groupId: string) {
  const g = (courseGroups.value ?? []).find(x => x.id === groupId)
  if (!g || g.members.includes(username) || groupBusy.value) return
  groupBusy.value = true
  rosterError.value = ''
  try {
    await $fetch(`/api/courses/${course.value?.slug}/groups/${groupId}`, {
      method: 'PATCH',
      body: { members: [...g.members, username] },
    })
    await refreshGroups()
  } catch (e) {
    rosterError.value = errText(e, 'Не удалось добавить в группу')
  } finally {
    groupBusy.value = false
  }
}

// создание группы с предустановленным учеником (?groupNew=<username>)
const newGroupTitle = ref('')
const newGroupBusy = ref(false)
const newGroupError = ref('')
const newGroupFor = computed(() => newGroupModal.routeValue.value ?? '')
watch(newGroupFor, () => {
  newGroupTitle.value = ''
  newGroupError.value = ''
})
function openNewGroup(username: string) {
  void newGroupModal.open(username)
}
async function createGroupWithStudent() {
  if (!newGroupFor.value || !newGroupTitle.value.trim() || newGroupBusy.value) return
  newGroupBusy.value = true
  newGroupError.value = ''
  try {
    await $fetch(`/api/courses/${course.value?.slug}/groups`, {
      method: 'POST',
      body: { title: newGroupTitle.value.trim(), members: [newGroupFor.value] },
    })
    void newGroupModal.close()
    await refreshGroups()
  } catch (e) {
    newGroupError.value = errText(e, 'Не удалось создать группу')
  } finally {
    newGroupBusy.value = false
  }
}

// live-обновление состава по SSE-событиям
onMounted(() => onNotification((n) => {
  if (n.course === course.value?.slug && n.type === 'roster.changed') {
    void refreshRoster()
  }
}))

const rosterError = ref('')
const rosterBusy = ref(false)
// Модалки в query: ?enroll=new, ?student=new, ?groupNew=<username>
const enrollModal = useRouteModal('enroll')
const studentModal = useRouteModal('student')
const newGroupModal = useRouteModal('groupNew')
const revealedSecret = ref('')

async function removeStudent(username: string) {
  rosterError.value = ''
  rosterBusy.value = true
  try {
    await $fetch(`/api/courses/${course.value?.slug}/roster`, {
      method: 'POST',
      body: { username, action: 'remove' },
    })
    await refreshRoster()
  } catch (e) {
    rosterError.value = errText(e, 'Не удалось изменить состав курса')
  } finally {
    rosterBusy.value = false
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <div class="card">
      <SectionHead>
        Учащиеся ({{ roster.length }})
        <template v-if="canManage" #actions>
          <AppDropdown>
            <template #trigger>
              <IconBtn icon="lucide:plus" label="Учащиеся" />
            </template>
            <template #menu="{ close }">
              <button @click="enrollModal.open('new'); close()">Записать учащегося на курс</button>
              <button @click="studentModal.open('new'); close()">Добавить нового учащегося</button>
            </template>
          </AppDropdown>
        </template>
      </SectionHead>

      <SecretReveal v-if="revealedSecret" :secret="revealedSecret" @hide="revealedSecret = ''" />

      <p v-if="rosterError" class="error mb-3">{{ rosterError }}</p>
      <div v-if="roster.length" class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Псевдоним</th>
            <th>Логин</th>
            <th>Группы</th>
            <th v-if="canManage" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in roster" :key="s.username">
            <td>{{ s.pseudonym }}</td>
            <td class="muted">{{ s.username }}</td>
            <td>
              <template v-if="groupsOf(s.username).length">
                <span
                  v-for="t in groupsOf(s.username)"
                  :key="t"
                  class="chip chip-accent mr-1 mb-0-5"
                >{{ t }}</span>
              </template>
              <span v-else class="muted">—</span>
            </td>
            <td v-if="canManage" class="row-actions">
              <AppDropdown>
                <template #trigger>
                  <IconBtn icon="lucide:user-plus" label="В группу" :disabled="groupBusy" />
                </template>
                <template #menu="{ close }">
                  <button
                    v-for="g in courseGroups ?? []"
                    :key="g.id"
                    :disabled="g.members.includes(s.username)"
                    @click="addToGroup(s.username, g.id); close()"
                  >
                    {{ g.title }}
                    <span v-if="g.members.includes(s.username)" class="muted">· уже в группе</span>
                  </button>
                  <button @click="openNewGroup(s.username); close()">
                    + Новая группа…
                  </button>
                </template>
              </AppDropdown>
              <IconBtn
                icon="lucide:trash-2"
                label="Исключить"
                danger
                :disabled="rosterBusy"
                @click="removeStudent(s.username)"
              />
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <p v-else class="muted">Учеников пока нет.</p>
    </div>

    <EnrollModal
      v-if="enrollModal.routeValue.value && course"
      :slug="course.slug"
      :enrolled="rosterUsernames"
      @close="enrollModal.close"
      @changed="enrollModal.close(); refreshRoster()"
    />
    <NewStudentPanel
      v-if="studentModal.routeValue.value && course"
      :slug="course.slug"
      @close="studentModal.close"
      @created="(pw) => { revealedSecret = pw ?? ''; studentModal.close(); refreshRoster() }"
    />

    <BaseModal
      v-if="newGroupFor"
      title="Новая группа"
      size="sm"
      sheet
      @close="newGroupModal.close"
    >
      <p class="muted mb-2-5">
        Ученик будет добавлен в группу сразу после создания.
      </p>
      <input
        v-model="newGroupTitle"
        placeholder="Название группы…"
        @keyup.enter="createGroupWithStudent"
      >
      <p v-if="newGroupError" class="error mt-2">{{ newGroupError }}</p>
      <template #foot>
        <button @click="newGroupModal.close">Отмена</button>
        <button
          class="primary"
          :disabled="newGroupBusy || !newGroupTitle.trim()"
          @click="createGroupWithStudent"
        >
          {{ newGroupBusy ? '…' : 'Создать' }}
        </button>
      </template>
    </BaseModal>
  </div>
  </div>
</template>
