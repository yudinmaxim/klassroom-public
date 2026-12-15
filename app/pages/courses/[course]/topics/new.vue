<script setup lang="ts">
import { errText } from '#shared/errors'
import type { ExternalLink } from '#shared/types'
import { useCourseContext } from '~/composables/useCourseContext'
import { MdEditor, MdPreview } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { useEditorFileDrop, type MdEditorExpose } from '~/composables/useEditorFileDrop'
import { normalizeExternalUrl, isHttpUrl, urlDomain } from '#shared/url'
import { extractExternalLinks } from '~/utils/file-ref'
import { PUBLIC_GROUP } from '#shared/types'
import { useMediaQuery } from '~/composables/useMediaQuery'

const route = useRoute()
const slug = computed(() => String(route.params.course))

const { data: coursePageData } = useCourseContext()
if (!coursePageData.value?.canMaterials) {
  throw createError({ statusCode: 403, message: 'Нет доступа', fatal: true })
}

const crumbs = useBreadcrumbs()
watchEffect(() => {
  const courseTitle = coursePageData.value?.course?.title ?? slug.value
  crumbs.value = [
    { label: 'Курсы', to: '/' },
    { label: courseTitle, to: `/courses/${slug.value}` },
    { label: 'Новая тема' },
  ]
})

const form = reactive({ title: '', content: '', links: [] as ExternalLink[], groups: [PUBLIC_GROUP] as string[] })

const validLinks = () => form.links.filter(l => l.title.trim() && l.url.trim())

/** Ссылки из текста → в блок «Ссылки» (дедуп по url). */
function syncLinksFromContent() {
  for (const l of extractExternalLinks(form.content)) {
    const url = normalizeExternalUrl(l.url)
    if (!isHttpUrl(url)) continue
    if (form.links.some(x => normalizeExternalUrl(x.url.trim()) === url)) continue
    if (form.links.length >= 50) break
    form.links.push({ title: (l.title || urlDomain(url)).slice(0, 120), url })
  }
}

// drag-and-drop: чипы ссылок и файлы ОС → markdown в редактор
const topicEditor = ref<MdEditorExpose | null>(null)
const topicDrop = useEditorFileDrop(topicEditor, () => [], { onOsFiles: uploadOsFiles })

// Мобильный редактор: без live-сплита — явный режим «Текст»/«Просмотр»
// (MdPreview вместо MdEditor). На десктопе — split-превью (preview=true).
const isMobile = useMediaQuery('(max-width: 640px)')
const editorMode = ref<'edit' | 'preview'>('edit')
const editorToolbars = computed(() =>
  isMobile.value ? MD_TOOLBARS.filter(t => t !== 'preview') : MD_TOOLBARS,
)

/** Выделить место в редакторе (для подсветки ссылки при блокировке удаления). */
function highlightInEditor(index: number, length: number) {
  const view = topicEditor.value?.getEditorView?.()
  if (!view) return
  view.dispatch({ selection: { anchor: index, head: index + length }, scrollIntoView: true })
  view.focus()
}

const saveError = ref('')
const saving = ref(false)
const createdId = ref('')

/** Ленивая материализация темы: создаём на диске при первом сохранении/вложении. */
async function ensureCreated(): Promise<string> {
  if (createdId.value) return createdId.value
  const created = await $fetch<{ material: { id: string } }>(
    `/api/courses/${slug.value}/topics`,
    { method: 'POST', body: { title: form.title, type: 'doc', content: form.content, links: validLinks(), groups: form.groups } },
  )
  createdId.value = created.material.id
  return createdId.value
}

async function save() {
  saving.value = true
  saveError.value = ''
  try {
    syncLinksFromContent()
    const existed = !!createdId.value
    const target = await ensureCreated()
    if (existed) {
      // тема создана лениво при вложении — досохраняем последние правки
      await $fetch(`/api/courses/${slug.value}/topics/${target}`, {
        method: 'PATCH',
        body: { title: form.title, content: form.content, links: validLinks(), groups: form.groups },
      })
    }
    await navigateTo(`/courses/${slug.value}/topics/${target}`)
  } catch (e) {
    saveError.value = errText(e, 'Не удалось создать тему')
  } finally {
    saving.value = false
  }
}

// --- вложения (ленивое создание темы) ---
const uploadError = ref('')
const uploadBusy = ref(false)
/** Вложения доступны, когда есть название ИЛИ тема уже создана лениво. */
const canAttach = computed(() => form.title.trim().length >= 3 || !!createdId.value)

async function attachFile(file: File) {
  uploadError.value = ''
  if (form.title.trim().length < 3) {
    uploadError.value = 'Укажите название темы, чтобы прикрепить файл'
    return
  }
  uploadBusy.value = true
  try {
    const target = await ensureCreated()
    const fd = new FormData()
    fd.append('file', file)
    await $fetch(`/api/courses/${slug.value}/topics/${target}/attachments`, {
      method: 'POST',
      body: fd,
    })
    await navigateTo(`/courses/${slug.value}/topics/${target}/edit`)
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось прикрепить файл')
    uploadBusy.value = false
  }
}

/** Файлы, брошенные на редактор: грузим (тема создаётся лениво), остаёмся на странице. */
async function uploadOsFiles(files: File[]): Promise<string[]> {
  uploadError.value = ''
  if (form.title.trim().length < 3) {
    uploadError.value = 'Укажите название темы, чтобы прикрепить файл'
    return []
  }
  uploadBusy.value = true
  const names: string[] = []
  try {
    const target = await ensureCreated()
    for (const f of files) {
      const fd = new FormData()
      fd.append('file', f)
      try {
        await $fetch(`/api/courses/${slug.value}/topics/${target}/attachments`, {
          method: 'POST',
          body: fd,
        })
        names.push(f.name)
      } catch (e) {
        uploadError.value = errText(e, 'Не удалось прикрепить файл')
      }
    }
  } catch (e) {
    uploadError.value = errText(e, 'Не удалось создать тему')
  } finally {
    uploadBusy.value = false
  }
  return names
}
</script>

<template>
  <div class="course-page">
  <div class="course-content">
    <header class="page-head">
      <h1 class="page-title">Новая тема</h1>
    </header>

    <p class="muted">При сохранении или прикреплении файла тема создастся автоматически.</p>

    <div>
      <label>
        Название
        <input v-model="form.title">
      </label>
      <div v-if="isMobile" class="editor-mode-tabs" role="tablist">
        <button
          type="button"
          :class="{ active: editorMode === 'edit' }"
          @click="editorMode = 'edit'"
        >Текст</button>
        <button
          type="button"
          :class="{ active: editorMode === 'preview' }"
          @click="editorMode = 'preview'"
        >Просмотр</button>
      </div>
      <div
        class="md-editor-wrap mt-2-5"
        @dragover="topicDrop.onDragover"
        @dragleave="topicDrop.onDragleave"
        @drop="topicDrop.onDrop"
      >
        <MdEditor
          v-if="!isMobile || editorMode === 'edit'"
          :key="isMobile ? 'mobile' : 'desktop'"
          id="klassroom-topic-new-editor"
          ref="topicEditor"
          v-model="form.content"
          language="en-US"
          :toolbars="editorToolbars"
          :preview="!isMobile"
        />
        <MdPreview v-else :model-value="form.content" />
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Вложения</h3>
        <details v-if="!canAttach" class="hint">
          <summary>Вложения</summary>
          <p class="muted mb-1-5 mt-1-5">
            Для прикрепления файла назовите тему.
          </p>
        </details>
        <details v-else class="hint">
          <summary>Как прикреплять файлы</summary>
          <p class="muted mb-1-5 mt-1-5 leading-[1.5]">
            Файл можно перетащить прямо в текст — вставится markdown-ссылка.
            В тексте: <code>![подпись](имя-файла.png)</code> — встроенная картинка,
            <code>[имя-файла.pdf](имя-файла.pdf)</code> — ссылка на файл (клик открывает предпросмотр).
            Тема создастся при загрузке.
          </p>
        </details>
        <AttachmentField
          :items="[]"
          :busy="uploadBusy"
          :disabled="!canAttach"
          @upload="attachFile"
        />
        <p v-if="uploadError" class="error">{{ uploadError }}</p>
      </div>
      <div class="mt-3-5">
        <h3 class="mb-1-5">Ссылки</h3>
        <LinksField v-model="form.links" :content="form.content" :highlight="highlightInEditor" />
      </div>
      <div class="mt-3-5">
        <GroupField v-model="form.groups" :slug="slug" />
      </div>
    </div>


  </div>

  <footer class="page-foot">
    <p v-if="saveError" class="error m-0">{{ saveError }}</p>
    <button class="primary" :disabled="saving || form.title.trim().length < 3" @click="save">
      {{ saving ? 'Сохраняю…' : 'Создать тему' }}
    </button>
    <button @click="navigateTo(`/courses/${slug}`)">Отмена</button>
  </footer>
  </div>
</template>
