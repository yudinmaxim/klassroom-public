<script setup lang="ts">
import { errText } from '#shared/errors'
import type { ExternalLink } from '#shared/types'
import { useCourseContext } from '~/composables/useCourseContext'
import { syncExternalLinks, validExternalLinks } from '~/utils/links'
import { PUBLIC_GROUP } from '#shared/types'

const route = useRoute()
const slug = computed(() => String(route.params.course))

const { data: coursePageData } = useCourseContext()
if (!coursePageData.value?.canAssignments) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = [
    { label: 'Курсы', to: '/' },
    { label: courseTitle, to: `/courses/${slug.value}` },
    { label: 'Новое задание' },
  ]
})

const form = reactive({
  title: '',
  due: '',
  maxPoints: null as number | null,
  description: '',
  allowResubmit: true,
  links: [] as ExternalLink[],
  groups: [PUBLIC_GROUP] as string[],
})

const saveError = ref('')
const saving = ref(false)
const canSave = computed(() => form.title.trim().length >= 3)

// drag-and-drop чипов ссылок в редактор описания → markdown-ссылка
const descEditor = ref<{ highlight: (i: number, l: number) => void } | null>(null)

/** Выделить место в редакторе (для подсветки ссылки при блокировке удаления). */
function highlightInEditor(index: number, length: number) {
  descEditor.value?.highlight(index, length)
}

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncExternalLinks(form.links, form.description)
    const res = await $fetch<{ assignment: { slug: string } }>(
      `/api/courses/${slug.value}/assignments`,
      {
        method: 'POST',
        body: {
          title: form.title,
          due: form.due || null,
          maxPoints: form.maxPoints,
          description: form.description,
          allowResubmit: form.allowResubmit,
          links: validExternalLinks(form.links),
          groups: form.groups,
        },
      },
    )
    await navigateTo(`/courses/${slug.value}/assignments/${res.assignment.id}`)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось создать задание')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Новое задание</h1>
    </header>

    <p class="muted">Задание создаётся в статусе «Не выдано» — при выдаче выберете, кому его показать: всем или конкретным ученикам.</p>

    <div class="form">
      <label>
        Название
        <input v-model="form.title">
      </label>
      <div class="row gap-4 flex-wrap">
        <label>
          Дата сдачи
          <input v-model="form.due" type="date">
        </label>
        <label>
          Макс. баллов
          <input v-model.number="form.maxPoints" type="number" min="1" max="1000" class="w-[110px]">
        </label>
        <label class="check">
          <input v-model="form.allowResubmit" type="checkbox">
          Разрешить пересдачу
        </label>
      </div>
      <MdEditorField
        id="klassroom-assignment-new-editor"
        ref="descEditor"
        v-model="form.description"
        class="mt-2-5"
      />
      <div class="mt-3-5">
        <h3 class="mb-1-5">Ссылки</h3>
        <LinksField v-model="form.links" :content="form.description" :highlight="highlightInEditor" />
      </div>
      <div class="mt-3-5">
        <GroupField v-model="form.groups" :slug="slug" />
      </div>
    </div>

  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button class="primary" :disabled="saving || !canSave" @click="save">
      {{ saving ? 'Создаю…' : 'Создать задание' }}
    </button>
    <button @click="navigateTo(`/courses/${slug}`)">Отмена</button>
  </footer>
  </div>
</template>
