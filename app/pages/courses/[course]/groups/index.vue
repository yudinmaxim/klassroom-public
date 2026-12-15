<script setup lang="ts">
import type { CourseGroup } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

const { data: coursePageData } = useCourseContext()
const course = computed(() => coursePageData.value?.course ?? null)
const slug = computed(() => course.value?.slug ?? '')
const canManage = computed(() => Boolean(coursePageData.value?.canManage))

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const c = course.value
  crumbs.value = c
    ? [
        { label: 'Курсы', to: '/' },
        { label: c.title, to: `/courses/${c.slug}` },
        { label: 'Группы' },
      ]
    : [{ label: 'Курсы', to: '/' }]
})

const groups = ref<CourseGroup[]>([])
const error = ref('')

async function load() {
  if (!slug.value) return
  error.value = ''
  try {
    groups.value = await $fetch<CourseGroup[]>(`/api/courses/${slug.value}/groups`)
  } catch (e) {
    error.value = errText(e, 'Не удалось загрузить группы')
  }
}
watch(slug, () => { void load() }, { immediate: true })

// --- создание (модалка, ?group=new) ---
const groupModal = useRouteModal('group')
const createOpen = computed(() => groupModal.routeValue.value === 'new')
const newTitle = ref('')
const creating = ref(false)
const createError = ref('')

watch(createOpen, (v) => {
  if (v) {
    newTitle.value = ''
    createError.value = ''
  }
})
function openCreate() {
  void groupModal.open('new')
}
async function create() {
  if (!slug.value || !newTitle.value.trim() || creating.value) return
  creating.value = true
  createError.value = ''
  try {
    const g = await $fetch<CourseGroup>(`/api/courses/${slug.value}/groups`, {
      method: 'POST',
      body: { title: newTitle.value.trim() },
    })
    // replace: модалка-запись в истории заменяется страницей группы —
    // «Назад» с неё ведёт на чистый список, а не на переоткрытие формы.
    await navigateTo(`/courses/${slug.value}/groups/${g.id}`, { replace: true })
  } catch (e) {
    createError.value = errText(e, 'Не удалось создать группу')
  } finally {
    creating.value = false
  }
}

function openGroup(g: CourseGroup) {
  void navigateTo(`/courses/${slug.value}/groups/${g.id}`)
}
</script>

<template>
  <div>
    <div class="card">
      <SectionHead>
        Группы
        <template v-if="canManage" #actions>
          <IconBtn icon="lucide:plus" label="Создать группу" @click="openCreate" />
        </template>
      </SectionHead>

      <p class="muted -mt-1-5">
        Подмножества учеников курса для отдельных тем, заданий и постов ленты.
      </p>

      <p v-if="error" class="error">{{ error }}</p>
      <div v-if="groups.length" class="table-scroll">
      <table class="data-table">
        <thead>
          <tr>
            <th>Группа</th>
            <th>Участников</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="g in groups"
            :key="g.id"
            class="is-clickable"
            tabindex="0"
            @click="openGroup(g)"
            @keydown.enter="openGroup(g)"
          >
            <td><strong>{{ g.title }}</strong></td>
            <td class="muted">{{ g.members.length }}</td>
          </tr>
        </tbody>
      </table>
      </div>
      <p v-else class="muted">Групп пока нет.</p>
    </div>

    <BaseModal
      v-if="createOpen"
      title="Новая группа"
      size="sm"
      sheet
      @close="groupModal.close"
    >
      <label>
        Название
        <input
          v-model="newTitle"
          placeholder="Например: Сильные"
          @keyup.enter="create"
        >
      </label>
      <p v-if="createError" class="error mt-2">{{ createError }}</p>
      <template #foot>
        <button @click="groupModal.close">Отмена</button>
        <button
          class="primary"
          :disabled="creating || !newTitle.trim()"
          @click="create"
        >
          {{ creating ? 'Создаю…' : 'Создать' }}
        </button>
      </template>
    </BaseModal>
  </div>
</template>
