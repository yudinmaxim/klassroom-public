<script setup lang="ts">
import type { DocPayload } from '#shared/types'
import { errText } from '#shared/errors'
import { useCourseContext } from '~/composables/useCourseContext'

const route = useRoute()
const slug = computed(() => String(route.params.course))
const materialId = computed(() => String(route.params.id))
const editUrl = computed(() => `/courses/${slug.value}/topics/${materialId.value}/edit`)

const { data, refresh, error: loadError } = await useFetch(
  `/api/courses/${slug.value}/topics/${materialId.value}`,
  // после сохранения в редакторе SSR payload-кэш может быть старым — перезапрашиваем
  { getCachedData: () => undefined },
)
if (loadError.value) {
  throw createError({ statusCode: 404, message: 'Тема не найдена', fatal: true })
}

const { data: coursePageData } = useCourseContext()
const canEdit = computed(() => coursePageData.value?.canMaterials ?? false)

const material = computed(() => data.value?.material ?? null)
// Вложенные страницы темы (прохождение проверки и т.п.) рендерятся через <NuxtPage/>
const isChildPage = computed(() => route.name !== 'courses-course-topics-id')
// вернулись из редактора — данные могли измениться, перечитываем
watch(isChildPage, (child) => { if (!child) void refresh() })
const docPayload = computed<DocPayload | null>(() =>
  material.value?.type === 'doc' ? (material.value.payload as DocPayload) : null,
)

// заголовки темы — в боковое оглавление (TopicsToc)
const topicToc = useTopicToc()
watchEffect(() => {
  topicToc.value = { id: material.value?.id ?? '', toc: material.value?.toc ?? [] }
})

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = material.value
    ? [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
        { label: 'Темы', to: `/courses/${slug.value}/topics` },
        { label: material.value.title },
      ]
    : [
        { label: 'Курсы', to: '/' },
        { label: courseTitle, to: `/courses/${slug.value}` },
      ]
})

const deleting = ref(false)
const deleteOpen = ref(false)

async function confirmRemoveMaterial() {
  deleteOpen.value = false
  deleting.value = true
  try {
    await $fetch(`/api/courses/${slug.value}/topics/${materialId.value}`, { method: 'DELETE' })
    await navigateTo(`/courses/${slug.value}`)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось удалить тему')
    deleting.value = false
  }
}
const saveError = ref('')

// --- вложения (только просмотр) ---
const attachmentUrl = (name: string) =>
  `/api/courses/${slug.value}/topics/${materialId.value}/attachments/${encodeURIComponent(name)}`

/** Соседние файлы темы для навигации в модалке предпросмотра. */
const topicFiles = computed(() =>
  (docPayload.value?.attachments ?? []).map(n => ({ name: n, url: attachmentUrl(n) })),
)

const fmtDate = (iso: string) => new Date(iso).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <NuxtPage v-if="isChildPage" />
  <div v-else-if="material" class="course-page">
  <div class="course-content">
    <header class="topic-head mb-8">
      <div class="min-w-0 flex-1">
        <h1 class="page-title">{{ material.title }}</h1>
        <p class="muted mt-1">Конспект · обновлён {{ fmtDate(material.updatedAt) }}
          <GroupChips :slug="slug" :groups="material.groups" />
        </p>
      </div>
      <AppDropdown v-if="canEdit" class="topic-actions">
        <template #trigger>
          <IconBtn icon="lucide:ellipsis-vertical" label="Действия с темой" />
        </template>
        <template #menu="{ close }">
          <button @click="navigateTo(editUrl); close()">Редактировать</button>
          <button class="danger" :disabled="deleting" @click="deleteOpen = true; close()">Удалить</button>
        </template>
      </AppDropdown>
    </header>

    <p v-if="saveError" class="error">{{ saveError }}</p>

    <div v-if="docPayload" class="md-layout">
      <div>
        <MdBody :html="material.html" :files="topicFiles" />

        <div v-if="docPayload.attachments.length" class="mt-7 border-t border-t-line pt-3-5">
          <h2>Вложения</h2>
          <FileChips :files="docPayload.attachments" :href-for="attachmentUrl" />
        </div>

        <LinkList
          v-if="docPayload.links.length"
          :links="docPayload.links"
          :course="slug"
          :entity="`topic:${material.id}`"
          :show-stats="canEdit"
        />

        <QuizSection :slug="slug" :material-id="material.id" :editable="false" />
      </div>
    </div>

  </div>

  <ConfirmModal
    v-if="deleteOpen"
    title="Удалить тему?"
    message="Тема будет удалена вместе со всеми вложениями. Восстановить можно только из git-журнала."
    confirm-label="Удалить"
    danger
    @confirm="confirmRemoveMaterial"
    @cancel="deleteOpen = false"
  />
  </div>
</template>
